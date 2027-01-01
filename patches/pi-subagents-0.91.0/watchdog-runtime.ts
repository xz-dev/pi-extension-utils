import { randomUUID } from "node:crypto";
import { constants, existsSync } from "node:fs";
import { lstat, mkdir, open, rename, unlink } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { getCurrentTools } from "@earendil-works/pi-ai";
import * as sdk from "@earendil-works/pi-coding-agent";
import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { dropUnansweredTrailingToolCalls, sanitizeUnsafeThinkingBlocks } from "../shared/fork-context.ts";
import {
	createDefaultChildSessionFactory,
	type ChildHookExtension,
	type ChildSession,
	type ChildRetryPolicy,
	type ParentProviderRegistry,
} from "../runs/shared/child-session.ts";
import { deriveForkPromptCacheKey } from "../runs/shared/child-tool-plan.ts";
import {
	applyForkSessionAffinity,
	modelBefore,
	projectForkRequest,
	rewriteForkCacheProviderRequest,
	systemMessagesBefore,
} from "../runs/shared/subagent-prompt-runtime.ts";

/**
 * Setup failure thrown after the native fork JSONL already exists. Carries
 * the exact locator so hosts can retain it as failure evidence instead of
 * dropping it with the generic error.
 */
export class WatchdogForkSetupError extends Error {
	constructor(
		message: string,
		readonly sessionFile: string,
		options?: { cause?: unknown },
	) {
		super(message, options);
		this.name = "WatchdogForkSetupError";
	}
}

export interface WatchdogForkInput {
	parent: sdk.ReadonlySessionManager;
	parentProviderRegistry: ParentProviderRegistry;
	cwd: string;
	agentDir: string;
	resultFile: string;
	model: string;
	/** Per-child retry policy: "disabled" (Continue) or "native" (Reflect). */
	retryPolicy: ChildRetryPolicy;
	signal?: AbortSignal;
	projectContext?: (messages: AgentMessage[]) => AgentMessage[];
	/** Restrict the fork to an explicit anchor entry instead of the current leaf. */
	anchorId?: string;
	/** Trusted host role text for the private request only. Never derive from evidence. */
	privateRole?: string;
	/** Execution profile; default result-write-only. */
	profile?: WatchdogExecutionProfile;
	/** Return to the host after the last helper batch rather than starting another model request. */
	finishOnHelperExhaustion?: boolean;
}

/** Built-in read-only local evidence tools admitted by the evidence profile. */
const EVIDENCE_TOOLS = ["read", "ls", "grep", "find"] as const;

export type WatchdogExecutionProfile =
	| { kind: "result-write-only" }
	| {
			kind: "read-only-evidence";
			/** Executed helper calls allowed across the whole operation. Default 10. */
			maxHelperCalls?: number;
			/** If supplied, only read exact host-approved text snapshots, never the filesystem. */
			evidenceText?: ReadonlyMap<string, string>;
	  };

type WatchdogRejectionKind =
	| "missing-submission"
	| "mixed-submission"
	| "multiple-submissions"
	| "forbidden-tool"
	| "wrong-destination"
	| "invalid-arguments"
	| "duplicate-evidence"
	| "evidence-budget"
	| "truncated-response";

// The downstream SDK holds a file descriptor and an occupancy lock until close().
type ForkManager = sdk.SessionManager & { close?(): void };

// createBranchedSession switches this separate manager to the exact fork. Do not read
// the JSONL back as one string: even a valid multi-record session can exceed V8's limit.
async function prepareFork(source: ForkManager, file: string) {
	const header = source.getHeader();
	if (!header) throw new Error("Missing fork header.");
	const entries = source.getEntries();
	const sanitized = sanitizeUnsafeThinkingBlocks(entries, false);
	const dropped = dropUnansweredTrailingToolCalls(entries);
	if (!sanitized && !dropped && existsSync(file)) return source;

	// Pi defers persistence for a branch without conversation messages. Publish only
	// a complete rewrite so a failed serialization leaves the native fork intact.
	await mkdir(dirname(file), { recursive: true });
	const temporary = `${file}.${randomUUID()}.tmp`;
	const handle = await open(temporary, "wx", 0o600);
	try {
		try {
			await handle.writeFile(`${JSON.stringify(header)}\n`);
			for (const entry of entries) await handle.writeFile(`${JSON.stringify(entry)}\n`);
		} finally {
			await handle.close();
		}
		await rename(temporary, file);
	} catch (error) {
		await unlink(temporary).catch(() => {});
		throw error;
	}
	// The rewrite replaced the inode and may have removed the leaf. Rebuild only in this case.
	return undefined;
}

// V8's per-record string overflow has no Node code. Only normalize it inside
// native session I/O, never when handling provider or plugin messages.
function nativeSizeError(error: unknown) {
	return error instanceof RangeError && !("code" in error) && error.message === "Invalid string length"
		? Object.assign(new RangeError(error.message, { cause: error }), { code: "ERR_STRING_TOO_LONG" })
		: error;
}

// A caller's abort reason need not be stringifiable. Never let formatting prevent cleanup.
function setupMessage(error: unknown) {
	try { return error instanceof Error ? error.message : String(error); }
	catch { return "Unknown private session error"; }
}

// Each extension installs a different module copy. Serialize setup for one parent, not child runs.
const QUEUES = Symbol.for("pi-extension-utils:private-fork-preparation:v1");
const host = globalThis as typeof globalThis & { [QUEUES]?: Map<string, Promise<void>> };
const queues = host[QUEUES] ??= new Map<string, Promise<void>>();

async function acquirePreparation(path: string, signal?: AbortSignal) {
	const previous = queues.get(path) ?? Promise.resolve();
	const slot = Promise.withResolvers<void>();
	// A cancelled waiter may finish before its predecessor. Keep the chain intact for its successor.
	const tail = previous.then(() => slot.promise);
	queues.set(path, tail);
	void tail.then(() => { if (queues.get(path) === tail) queues.delete(path); });
	const abort = Promise.withResolvers<never>();
	const cancel = () => abort.reject(signal?.reason);
	try {
		signal?.addEventListener("abort", cancel, { once: true });
		await Promise.race([previous, abort.promise]);
		signal?.throwIfAborted();
		return slot.resolve;
	} catch (error) {
		slot.resolve();
		throw error;
	} finally {
		signal?.removeEventListener("abort", cancel);
	}
}

export function createWatchdogRuntime() {
	const factory = createDefaultChildSessionFactory({ loadPiCodingAgent: async () => sdk });
	return {
		async fork(input: WatchdogForkInput): Promise<ChildSession> {
			if (input.signal?.aborted) throw input.signal.reason;
			const parentFile = input.parent.getSessionFile();
			const anchor = input.anchorId ?? input.parent.getLeafId();
			if (!parentFile || !existsSync(parentFile) || !anchor) throw new Error("The private inquiry requires a persisted parent and fork anchor.");
			// Keep private sessions outside Pi's top-level resume candidates.
			const dir = join(dirname(parentFile), basename(parentFile, ".jsonl"), "forks", randomUUID());
			let sessionFile: string | undefined;
			let manager: ForkManager | undefined;
			const fail = (message: string, cause?: unknown): never => {
				manager?.close?.();
				if (sessionFile !== undefined) throw new WatchdogForkSetupError(message, sessionFile, { cause });
				throw cause instanceof Error ? cause : new Error(message);
			};
			const release = await acquirePreparation(resolve(parentFile), input.signal);
			try {
				input.signal?.throwIfAborted();
				if (input.parent.getSessionFile() !== parentFile) throw new Error("The private fork parent changed while queued.");
				// Stock Pi has no snapshot handoff. Never pass the live parent to createBranchedSession.
				const parent = input.parent as sdk.ReadonlySessionManager & {
					openForkSource?(sessionDir: string, cwd: string): ForkManager;
				};
				const source: ForkManager = parent.openForkSource?.(dir, input.cwd) ?? sdk.SessionManager.open(parentFile, dir, input.cwd);
				try {
					sessionFile = source.createBranchedSession(anchor);
					if (sessionFile) manager = await prepareFork(source, sessionFile);
				} catch (error) {
					// The SDK switches paths before writing the file. A partial write may throw before return.
					const candidate = source.getSessionFile();
					if (candidate && dirname(resolve(candidate)) === resolve(dir)) sessionFile = candidate;
					throw error;
				} finally {
					if (!manager) source.close?.();
				}
				if (!sessionFile) throw new Error("The private inquiry requires a full fork.");
				input.signal?.throwIfAborted();
				manager ??= sdk.SessionManager.open(sessionFile, undefined, input.cwd);
			} catch (error) {
				if (input.signal?.aborted) {
					if (!sessionFile) throw input.signal.reason;
					return fail("Private fork cancelled during preparation.", input.signal.reason);
				}
				return fail(`Failed to create forked subagent session: ${setupMessage(error)}`, nativeSizeError(error));
			} finally {
				release();
			}
			let forkedAt: number;
			let parentProjection;
			try {
				forkedAt = Date.parse(manager!.getHeader()?.timestamp ?? "");
				if (!Number.isFinite(forkedAt)) throw new Error("Invalid private fork timestamp.");
				parentProjection = manager!.buildSessionProjection();
			} catch (error) {
				return fail(setupMessage(error), error);
			}
			// This frozen projection predates child creation; a compaction checkpoint
			// can share the fork's millisecond and still belongs to the parent.
			const inherited = systemMessagesBefore(parentProjection!.messages, Number.POSITIVE_INFINITY);
			if (inherited.length === 0) fail("The parent has no inheritable system state.");
			const parentModel = modelBefore(parentProjection!.entries, Number.POSITIVE_INFINITY);
			const cacheKey = deriveForkPromptCacheKey(input.parent.getSessionId());
			const resultFile = resolve(input.resultFile);
			let active = false;
			let allowedWrite: string | undefined;
			let attemptRejection: WatchdogRejectionKind | undefined;
			let writeFailure: unknown;
			const evidence = input.profile?.kind === "read-only-evidence";
			const snapshots = input.profile?.kind === "read-only-evidence" && input.profile.evidenceText !== undefined
				? new Map(input.profile.evidenceText) : undefined;
			const helperLimit = input.profile?.kind === "read-only-evidence" ? input.profile.maxHelperCalls ?? 10 : 0;
			// One helper allowance for the whole operation, never reset per attempt.
			let helpersAdmitted = 0;
			let workExhausted = false;
			const hasResultOnlyEvidence = () => input.finishOnHelperExhaustion && evidence && helpersAdmitted >= helperLimit;
			const admittedHelpers = new Set<string>();
			const writeResult = async (content: string) => {
				// Windows has no O_NOFOLLOW: the opened descriptor must also match the link-free lstat identity.
				const before = await lstat(resultFile, { bigint: true });
				if (!before.isFile()) throw new Error("The decision result must be a regular file.");
				const file = await open(resultFile, constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
				try {
					const after = await file.stat({ bigint: true });
					if (!after.isFile() || after.ino === 0n || after.dev !== before.dev || after.ino !== before.ino) throw new Error("The decision result must be a regular file.");
					await file.truncate(0);
					await file.writeFile(content, "utf8");
				} finally {
					await file.close();
				}
			};
			const singleResponse: ChildHookExtension = {
				name: "pi-extension-utils:single-response",
				factory(pi) {
					if (snapshots) {
						pi.registerTool({
							...sdk.createReadToolDefinition(input.cwd),
							async execute(_id, args) {
								const text = snapshots.get(args.path);
								if (!active || text === undefined) throw new Error("Evidence unavailable.");
								return { content: [{ type: "text", text }], details: undefined };
							},
						});
					}
					const writer = sdk.createWriteToolDefinition(input.cwd, {
						operations: {
							mkdir: async (path) => {
								if (resolve(path) !== dirname(resultFile)) throw new Error("Invalid result directory.");
							},
							writeFile: async (path, content) => {
								if (resolve(path) !== resultFile) throw new Error("Invalid result path.");
								await writeResult(content);
							},
						},
					});
					pi.registerTool({
						...writer,
						async execute(callId, args, signal, onUpdate, ctx) {
							try {
								if (!active || callId !== allowedWrite) throw new Error("No authorized result write.");
								return { ...await writer.execute(callId, args, signal, onUpdate, ctx), terminate: true };
							} catch (error) {
								writeFailure = error;
								return { content: [{ type: "text", text: "Decision result write failed." }], details: undefined, isError: true, terminate: true };
							}
						},
					});
					pi.on("before_agent_start", () => {
						if (hasResultOnlyEvidence()) pi.setActiveTools(["write"]);
					});
					// Defense in depth: only calls admitted at message_end ever execute.
					pi.on("tool_call", (event) => {
						if (active && event.toolName === "write" && event.toolCallId === allowedWrite) return;
						if (active && event.toolName !== "write" && admittedHelpers.delete(event.toolCallId)) {
							helpersAdmitted++;
							workExhausted = input.finishOnHelperExhaustion === true && helpersAdmitted === helperLimit;
							return;
						}
						return { block: true, reason: "Not an admitted private inquiry call." };
					});
					pi.on("message_end", (event) => {
						const message = event.message;
						if (message.role !== "assistant" || message.stopReason === "aborted" || message.stopReason === "error") return;
						const calls = message.content.filter((block) => block.type === "toolCall");
						const writes = calls.filter((call) => call.name === "write");
						const write = writes[0];
						if (message.stopReason === "length") {
							attemptRejection = "truncated-response";
						} else if (writes.length > 1) {
							attemptRejection = "multiple-submissions";
						} else if (write && calls.length > 1) {
							attemptRejection = "mixed-submission";
						} else if (write) {
							const args = write.arguments;
							if (!args || typeof args !== "object" || Array.isArray(args) || typeof args.path !== "string" || typeof args.content !== "string") {
								attemptRejection = "invalid-arguments";
							} else if (resolve(input.cwd, args.path) !== resultFile) {
								attemptRejection = "wrong-destination";
							} else {
								allowedWrite = write.id;
								return;
							}
						} else if (calls.length === 0) {
							attemptRejection = "missing-submission";
						} else if (snapshots && !calls.every(({ name, arguments: args }) => name === "read" && typeof args?.path === "string" && snapshots.has(args.path))) {
							attemptRejection = "forbidden-tool";
						} else if (!evidence || !calls.every((call) => (EVIDENCE_TOOLS as readonly string[]).includes(call.name))) {
							attemptRejection = "forbidden-tool";
						} else if (new Set(calls.map((call) => call.id)).size !== calls.length || new Set(calls.map((call) => `${call.name}:${JSON.stringify(call.arguments)}`)).size !== calls.length) {
							attemptRejection = "duplicate-evidence";
						} else if (helpersAdmitted + calls.length > helperLimit) {
							attemptRejection = "evidence-budget";
						} else {
							for (const call of calls) admittedHelpers.add(call.id);
							return;
						}
						return { message: { ...message, content: message.content.filter((block) => block.type !== "toolCall"), stopReason: "stop" } };
					});
				},
			};
			const projection: ChildHookExtension = {
				name: "pi-extension-utils:private-fork",
				factory(pi) {
					pi.on("context", (event) => input.projectContext
						? { messages: input.projectContext(event.messages) }
						: undefined);
					pi.on("context_with_system", (event) => {
						let messages = projectForkRequest(event.messages, inherited, forkedAt);
						if (input.privateRole) {
							messages = messages.slice();
							// Preserve the inherited prefix on hosts supporting mid-conversation system messages.
							const at = messages.findIndex((m) => m.role === "user" && m.timestamp >= forkedAt);
							messages.splice(at < 0 ? messages.length : at, 0, { role: "system", content: input.privateRole, timestamp: forkedAt });
						}
						if (!hasResultOnlyEvidence()) return { messages };
						// Cached fork projection can retain declarations from the parent prefix.
						const toolsRemoved = getCurrentTools(messages).filter(({ name }) => name !== "write").map(({ name }) => ({ name }));
						return { messages: toolsRemoved.length ? [...messages, { role: "system", content: "", toolsRemoved, timestamp: Date.now() }] : messages };
					});
					pi.on("before_provider_headers", (event, ctx) => {
						applyForkSessionAffinity(event.headers, ctx.model, input.parent.getSessionId(), parentModel);
					});
					pi.on("before_provider_request", (event, ctx) =>
						rewriteForkCacheProviderRequest(event, ctx, cacheKey));
				},
			};
			let child: ChildSession;
			try {
				child = await factory.create({
					cwd: input.cwd,
					agentDir: input.agentDir,
					projectTrusted: false,
					parentProviderRegistry: input.parentProviderRegistry,
					parentSessionFile: input.parent.getSessionFile(),
					// The child owns the already inspected fork, not another copy of its transcript.
					storage: { kind: "file", sessionFile, manager },
					model: input.model,
					autoRetryPolicy: input.retryPolicy,
					shouldEndTurn: () => workExhausted,
					signal: input.signal,
					tools: snapshots ? ["write", "read"] : evidence ? ["write", ...EVIDENCE_TOOLS] : ["write"],
					extensionPaths: [],
					ambientExtensions: false,
					hooks: [singleResponse, projection],
					noSkills: true,
					noContextFiles: true,
					systemPrompt: "",
					runtime: {
						cwd: input.cwd,
						fanoutChild: false,
						depth: 1,
						maxDepth: 1,
						waitTool: { enabled: false },
						fast: false,
					},
				});
			} catch (error) {
				// Child startup failed after the fork JSONL was created: retain
				// the known locator on the typed error for failure evidence.
				if (error instanceof WatchdogForkSetupError) {
					manager?.close?.();
					throw error;
				}
				if (input.signal?.aborted) return fail("Private child startup cancelled.", input.signal.reason);
				return fail(`Private child startup: ${setupMessage(error)}`, error);
			}
			const dispose = child.dispose;
			let disposed: Promise<void> | undefined;
			child.dispose = () => disposed ??= dispose().finally(() => manager?.close?.());
			const prompt = child.prompt;
			child.prompt = async (text) => {
				if (active) throw new Error("A private decision response is already running.");
				active = true;
				allowedWrite = undefined;
				attemptRejection = undefined;
				writeFailure = undefined;
				workExhausted = false;
				admittedHelpers.clear();
				try {
					await writeResult("{}");
					await prompt(text);
					if (writeFailure) throw writeFailure;
				} finally {
					active = false;
				}
			};
			Object.defineProperty(child, "attemptRejection", { get: () => attemptRejection });
			// Legacy libraries and adapters may only read the string diagnostic.
			Object.defineProperty(child, "attemptError", { get: () => {
				if (attemptRejection === undefined) return;
				if (attemptRejection === "evidence-budget") return `The evidence lookup budget (${helperLimit}) is exhausted or would be exceeded; nothing was executed. Write the result file now.`;
				if (attemptRejection === "duplicate-evidence") return "Duplicate evidence calls in one response are not allowed; nothing was executed.";
				if (snapshots && attemptRejection === "forbidden-tool") return "Read only listed evidence snapshots by exact name. Nothing was executed.";
				if (evidence && attemptRejection !== "missing-submission" && attemptRejection !== "truncated-response") return "A response must be either one write call to the designated result file, or only read/ls/grep/find evidence calls; nothing was executed.";
				return "Expected exactly one write call to the designated decision result file, with string path and content.";
			} });
			Object.defineProperty(child, "helperCalls", { get: () => helpersAdmitted });
			Object.defineProperty(child, "workExhausted", { get: () => workExhausted });
			return child;
		},
		dispose: () => factory.dispose(),
	};
}
