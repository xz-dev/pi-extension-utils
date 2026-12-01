import type { PrivateSessionEvidence } from "./core.js";

type Phase = "preparing" | "waiting for model" | "tools" | "validating" | "correcting";
type Stream = { readonly kind: "thinking" | "writing" | "tool call"; readonly count: number };

export interface InquiryProgress {
	readonly operation: symbol;
	readonly startedAt: number;
	readonly wholeAttempt: number;
	readonly wholeAttemptLimit: number;
	readonly phase: Phase;
	readonly answer?: number;
	readonly answerLimit?: number;
	readonly inquiry?: "initial" | "reconsideration";
	readonly tools?: readonly string[];
	readonly stream?: Stream;
}

export interface InquiryProgressOptions {
	readonly onProgress?: (progress: InquiryProgress) => void;
}

const evidenceTools = new Set(["read", "ls", "grep", "find"]);
const object = (value: unknown) => typeof value === "object" && value !== null ? value as Record<string, unknown> : undefined;

/** Starts one observer scope per whole attempt; no subscriptions or host UI are owned here. */
export function createInquiryProgress(options: InquiryProgressOptions, wholeAttemptLimit: number, cancelled: () => boolean) {
	if (!options.onProgress) return;
	const operation = Symbol("private inquiry");
	const startedAt = Date.now();
	let current = 0;
	return (wholeAttempt: number) => {
		current = wholeAttempt;
		let open = true;
		let phase: Phase = "preparing";
		let answerData: Pick<InquiryProgress, "answer" | "answerLimit" | "inquiry"> = {};
		let stream: Stream | undefined;
		const tools = new Map<string, string>();
		const emit = () => {
			if (!open || current !== wholeAttempt) return;
			try {
				if (cancelled()) return;
				options.onProgress?.({
					operation, startedAt, wholeAttempt, wholeAttemptLimit, phase,
					...answerData,
					...(tools.size ? { tools: [...new Set(tools.values())] } : {}),
					...(stream === undefined ? {} : { stream: { ...stream } }),
				});
			} catch {
				// Best-effort, never an authority or execution hook.
			}
		};
		emit();
		return {
			close() { open = false; },
			setPhase(next: Phase) { phase = next; emit(); },
			startAnswer(answer: number, answerLimit: number, inquiry: NonNullable<InquiryProgress["inquiry"]>) {
				answerData = { answer, answerLimit, inquiry };
				phase = answer > 1 ? "correcting" : "waiting for model";
				tools.clear();
				stream = undefined;
				emit();
			},
			event(event: unknown) {
				const e = object(event);
				if (!open || current !== wholeAttempt || e === undefined) return;
				const waiting = (answerData.answer ?? 0) > 1 ? "correcting" : "waiting for model";
				if (e.type === "tool_execution_start" && typeof e.toolCallId === "string" && typeof e.toolName === "string" && evidenceTools.has(e.toolName)) {
					tools.set(e.toolCallId, e.toolName);
					phase = "tools";
				} else if (e.type === "tool_execution_end" && typeof e.toolCallId === "string" && tools.delete(e.toolCallId)) {
					phase = tools.size ? "tools" : waiting;
				} else if (e.type === "message_update" && object(e.message)?.role === "assistant") {
					const delta = object(e.assistantMessageEvent);
					const kind = delta?.type === "thinking_delta" ? "thinking" : delta?.type === "text_delta" ? "writing" : delta?.type === "toolcall_delta" ? "tool call" : undefined;
					if (!kind || typeof delta?.delta !== "string") return;
					const count = (stream?.count ?? 0) + delta.delta.length;
					const repaint = stream?.kind !== kind || Math.floor((stream?.count ?? 0) / 24) !== Math.floor(count / 24);
					stream = { kind, count };
					if (!repaint) return;
				} else if ((e.type === "message_end" || e.type === "message_start") && object(e.message)?.role === "assistant" && stream !== undefined) {
					stream = undefined;
				} else {
					return;
				}
				emit();
			},
		};
	};
}

type Width = { readonly columns: number; truncate(text: string, width: number, ellipsis?: string): string };

export function formatInquiryProgress(progress: InquiryProgress, options: {
	readonly label?: string;
	readonly now?: number;
	readonly details?: boolean;
	readonly width?: Width;
} = {}): string {
	const phase = progress.phase === "tools" && options.details && progress.tools?.length
		? `tools: ${progress.tools.join(", ")}` : progress.phase;
	const elapsed = Math.floor(Math.max(0, (options.now ?? Date.now()) - progress.startedAt) / 1000);
	const counters = [
		`child ${progress.wholeAttempt}/${progress.wholeAttemptLimit}`,
		...(progress.answer === undefined ? [] : [`answer ${progress.answer}/${progress.answerLimit}`]),
	].join(", ");
	const stream = options.details && progress.stream && (progress.phase === "correcting" || progress.phase === "waiting for model")
		? ` | ${progress.stream.kind} ${progress.stream.count}` : "";
	const label = options.label ? `${options.label} | ` : "";
	const compact = `${label}${progress.phase} | ${counters}`;
	const full = `${label}${phase} | ${counters} | ${elapsed}s${stream}`;
	if (!options.width) return full;
	const columns = Math.max(0, options.width.columns);
	if (options.width.truncate(full, columns, "") === full) return full;
	if (options.width.truncate(compact, columns, "") === compact) return compact;
	const compactCounters = `C${progress.wholeAttempt}/${progress.wholeAttemptLimit}${progress.answer === undefined ? "" : ` A${progress.answer}/${progress.answerLimit}`}`;
	return options.width.truncate(`${label}${progress.phase} | ${compactCounters}`, columns);
}

export function inquiryFailureSummary(category: "invalid" | "setup" | "execution"): string {
	if (category === "invalid") return "Result corrections exhausted";
	return category === "setup" ? "Private review could not start" : "Private review ended in an execution error";
}

export function formatInquiryFailure(input: {
	readonly summary: string;
	/** Caller-approved final error only. Omit to suppress the preview. */
	readonly error?: string;
	readonly session?: PrivateSessionEvidence;
	readonly columns?: number | undefined;
	readonly text: Pick<Width, "truncate"> & { strip(text: string): string; wrap(text: string, width: number): string[] };
}): string {
	const { text, session } = input;
	const columns = input.columns !== undefined && Number.isInteger(input.columns) && input.columns > 0 ? input.columns : 80;
	const width = Math.max(1, columns - 2);
	const error = input.error === undefined ? "" : text.strip(input.error).trim();
	const lines = error ? text.wrap(`Last error: ${error}`, width) : [];
	const preview = lines.length <= 2 ? lines : [lines[0] ?? "", `${text.truncate(lines[1] ?? "", width - 1, "")}…`];
	const evidence = session?.kind === "available" && !session.path.includes("\n") && !session.path.includes("\r") && text.strip(session.path) === session.path
		? `Private session JSONL retained: ${session.path}`
		: session?.kind === "unavailable" && session.reason === "no-session"
			? "No private session was created."
			: `Private session evidence unavailable${session?.kind === "unavailable" ? ` (${session.reason})` : ""}.`;
	return [input.summary, ...preview, evidence].join("\n");
}
