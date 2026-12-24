import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type {
	ModelRuntime,
	ReadonlySessionManager,
} from "@earendil-works/pi-coding-agent";

export type ChildRetryPolicy = "disabled" | "native";

/**
 * Setup failure thrown after the native fork JSONL already exists. Carries
 * the exact locator so hosts can retain it as failure evidence instead of
 * dropping it with the generic error.
 */
export declare class WatchdogForkSetupError extends Error {
	constructor(message: string, sessionFile: string, options?: { cause?: unknown });
	readonly sessionFile: string;
}

export interface WatchdogForkInput {
	parent: ReadonlySessionManager;
	parentProviderRegistry: Pick<ModelRuntime, "getRegisteredProviderIds" | "getRegisteredProviderConfig" | "getRegisteredNativeProvider">;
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
	/** Optional host-authored private system instruction, never part of parent history. */
	privateRole?: string;
	/** Execution profile; default result-write-only. */
	profile?: WatchdogExecutionProfile;
	/** Return to the host after the last helper batch rather than starting another model request. */
	finishOnHelperExhaustion?: boolean;
}

/**
 * result-write-only: exactly one write to the designated file per response.
 * read-only-evidence: additionally admits helper-only batches of built-in
 * read/ls/grep/find, bounded by one operation-wide allowance (default 10).
 * With evidenceText, only read of exact supplied text snapshots is admitted, never disk reads.
 * Helper turns stay inside one terminal attempt; mixed, duplicate, unknown
 * or over-budget batches are rejected before any effect.
 */
export type WatchdogExecutionProfile =
	| { kind: "result-write-only" }
	| { kind: "read-only-evidence"; maxHelperCalls?: number; evidenceText?: ReadonlyMap<string, string> };

export type WatchdogRejectionKind =
	| "missing-submission"
	| "mixed-submission"
	| "multiple-submissions"
	| "forbidden-tool"
	| "wrong-destination"
	| "invalid-arguments"
	| "duplicate-evidence"
	| "evidence-budget"
	| "truncated-response";

export interface WatchdogChildSession {
	prompt(text: string): Promise<void>;
	abort(): Promise<void>;
	dispose(): Promise<void>;
	subscribe(listener: (event: { type: string; [key: string]: unknown }) => void): () => void;
	readonly messages: readonly AgentMessage[];
	readonly sessionFile: string | undefined;
	readonly sessionId: string;
	readonly modelId: string | undefined;
	readonly inheritedProvider?: string;
	readonly attemptError?: string;
	readonly attemptRejection?: WatchdogRejectionKind;
	/** Helper calls admitted so far in this operation (evidence profile). */
	readonly helperCalls?: number;
	/** The preceding prompt stopped at the helper boundary before requesting a result. */
	readonly workExhausted?: boolean;
}

export interface WatchdogRuntime {
	fork(input: WatchdogForkInput): Promise<WatchdogChildSession>;
	dispose(): void;
}

export declare function createWatchdogRuntime(): WatchdogRuntime;
