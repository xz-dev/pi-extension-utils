// Browser-safe request progress shared by provider adapters and host UIs.
export type RequestPhase = "request" | "connecting" | "waiting" | "waiting output" | "response";
export type RequestPhaseObserver = (phase: RequestPhase, transport?: string) => void;

export function formatRequestPhase(phase: RequestPhase, transport?: string): string {
	return transport ? `${transport} · ${phase}` : phase;
}

/** A failing or slow status observer must never retry or delay an inference. */
function observe(callback: () => void): void {
	try {
		void Promise.resolve(callback()).catch(() => {});
	} catch { /* Best effort only. */ }
}

type OutputEvent = {
	type: string;
	delta?: string;
	content?: string;
	contentIndex?: number;
	partial?: { content: readonly { type: string; text?: string; thinking?: string }[] };
};

/** One tracker per logical request. A new attempt starts with request or connecting. */
export function createRequestProgress(notify?: RequestPhaseObserver, signal?: AbortSignal) {
	let phase: RequestPhase | undefined;
	let transport: string | undefined;
	function report(next: RequestPhase, label?: string): void {
		if (!notify || signal?.aborted) return;
		// Headers and stream events can both report the same response, even after output begins.
		if (next === "waiting" && (phase === "waiting output" || phase === "response")) return;
		if (next === "waiting output" && phase === "response") return;
		if (next !== "request" && next !== "connecting") label ??= transport;
		if (phase === next && transport === label) return;
		phase = next;
		transport = label;
		observe(() => notify(next, label));
	}

	function setTransport(label: string | undefined): void {
		if (!label) transport = undefined;
		else if (phase) report(phase, label);
		else transport = label;
	}

	function observeOutput(event: OutputEvent): void {
		if (!notify || phase === "response") return;
		switch (event.type) {
			case "text_start":
			case "thinking_start": {
				const block = event.contentIndex === undefined ? undefined : event.partial?.content[event.contentIndex];
				if (block?.type === "text" && block.text?.trim()) report("response");
				if (block?.type === "thinking" && block.thinking?.trim()) report("response");
				break;
			}
			case "toolcall_start":
			case "toolcall_end":
				report("response");
				break;
			case "toolcall_delta":
			case "text_delta":
			case "thinking_delta":
				if (event.delta?.trim()) report("response");
				break;
			case "text_end":
			case "thinking_end":
				if (event.content?.trim()) report("response");
		}
	}
	return { report, setTransport, observeOutput };
}

/** Wrap the final HTTP sender inside compression. Dispatch does not imply server receipt. */
export function observeRequestDispatch(
	send: typeof globalThis.fetch,
	onDispatch?: (encoding: string | undefined) => void,
): typeof globalThis.fetch {
	if (!onDispatch) return send;
	return (input, init) => {
		const result = send(input, init);
		observe(() => {
			const request = input instanceof Request ? input : undefined;
			if ((init?.method ?? request?.method)?.toUpperCase() !== "POST") return;
			const headers = new Headers(init?.headers ?? request?.headers);
			return onDispatch(headers.get("content-encoding") ?? undefined);
		});
		return result;
	};
}
