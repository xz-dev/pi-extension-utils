import type { WatchdogForkInput, WatchdogRuntime } from "private-inquiry-subagents-runtime/watchdog-runtime";
import { type InquiryProgressOptions } from "./presentation.js";
import type { InquiryRejection } from "./rejection.js";
/**
 * Host-side private inquiry operation — the proven private-decision core
 * (originally the design Decisions 4-7 adapter of
 * isolate-watchdog-decisions-in-private-fork), moved here verbatim and made
 * consumer-neutral.
 *
 * One whole attempt = one private /var/tmp directory with a result file
 * initialized to `{}`, one child created through `WatchdogRuntime.fork`, and
 * by default up to two inquiry rounds in that child. Opt-in `reviewRounds`
 * sets a separate bound for repeated semantic review. Each round consumes at most
 * INVALID_ATTEMPT_LIMIT settled model responses; only normally settled
 * responses count as format attempts. Setup, file write/read, provider,
 * cancelled, and stale outcomes are typed failures, never format
 * corrections.
 *
 * The host owns policy and prompt wording via the `validate`, `prompt`,
 * `correction`, and `review` callbacks. This core appends the actual
 * JSON-encoded result path inside <private_inquiry_result_file>...</...> to
 * the callback text. No structured_output instructions are involved; the
 * file is the only result transport.
 */
/** Default marker element appended to every prompt carrying the actual result path. */
export declare const RESULT_FILE_TAG = "private_inquiry_result_file";
/** Default result filename inside the per-inquiry private directory. */
export declare const RESULT_FILE_NAME = "inquiry.json";
/**
 * Default mkdtemp prefix of the per-inquiry private directory: /var/tmp on
 * POSIX (disk-backed, unlike a RAM /tmp), the OS temp dir elsewhere.
 */
export declare const RESULT_DIR_PREFIX: string;
/**
 * Consumer-visible result-file naming. Consumers that already published a
 * marker/file contract (Continue: watchdog_result_file, decision.json,
 * /var/tmp/watchdog-decision-) pass it here so adoption changes no literal.
 */
export interface ResultFileNaming {
    readonly tag?: string;
    readonly fileName?: string;
    readonly dirPrefix?: string;
}
/**
 * The fixed re-ask budget: consumed invalid responses per inquiry round.
 * Consumers may override per operation via `invalidAttemptLimit`.
 */
export declare const INVALID_ATTEMPT_LIMIT = 3;
/** Consumer-supplied payload validation result (design D3). */
export type PayloadValidation<T> = {
    readonly valid: true;
    readonly value: T;
} | {
    readonly valid: false;
    readonly error: string;
    readonly rejection?: Extract<InquiryRejection, {
        kind: "schema";
    }>;
};
/** Safe per-response observation handed to the optional audit callback. */
export interface PrivateDecisionObservation<T = unknown> {
    /** Which inquiry round produced this response. */
    readonly inquiry: "initial" | "reconsideration";
    /** 1-based consumed-response number inside this inquiry. */
    readonly attempt: number;
    readonly sessionId: string;
    readonly outcome: {
        readonly kind: "valid";
        readonly decision: T;
    } | {
        readonly kind: "invalid";
        readonly error: string;
        readonly rejection?: InquiryRejection;
    };
}
/**
 * Truthful availability of the exact child's native session JSONL after
 * settlement. `available` carries the verified absolute path of a regular,
 * readable file; `unavailable` gives a bounded host-side reason instead of
 * an invented or unverified path. Retained evidence is diagnostic only —
 * never an execution or result authority.
 */
export type PrivateSessionEvidence = {
    readonly kind: "available";
    /** Verified absolute path of the retained native session JSONL. */
    readonly path: string;
    readonly sessionId?: string;
} | {
    readonly kind: "unavailable";
    readonly reason: "no-session" | "missing" | "not-regular-file" | "unreadable" | "not-absolute";
    readonly sessionId?: string;
};
/** Terminal result of one logical private inquiry. */
export type PrivateDecisionResult<T = unknown> = {
    readonly kind: "decision";
    readonly decision: T;
    readonly sessionId: string;
    readonly session?: PrivateSessionEvidence;
    /** True when the decision came from the reconsideration inquiry. */
    readonly reconsidered: boolean;
} | {
    readonly kind: "decision-failed";
    readonly error: string;
    readonly reviewFailure?: "incomplete" | "rejected";
    readonly rejection?: InquiryRejection;
    readonly sessionId: string;
    readonly session?: PrivateSessionEvidence;
    readonly reconsidered: boolean;
} | {
    readonly kind: "cancelled";
    readonly sessionId?: string;
    readonly session?: PrivateSessionEvidence;
} | {
    readonly kind: "execution-error";
    readonly error: string;
    readonly stage?: "setup";
    /** The captured fork exceeded a runtime size limit. Replacing the child cannot help. */
    readonly forkSizeLimit?: true;
    readonly sessionId?: string;
    readonly session?: PrivateSessionEvidence;
};
export interface PrivateDecisionOptions<T = unknown> extends InquiryProgressOptions {
    readonly runtime: WatchdogRuntime;
    /** Total whole attempts, including the first. Default 1. */
    readonly wholeAttemptLimit?: number;
    /** Fork input minus host-owned agentDir/resultFile, allocated here. */
    readonly fork: Omit<WatchdogForkInput, "agentDir" | "resultFile">;
    /** Consumed invalid responses allowed per inquiry round. Default 3. */
    readonly invalidAttemptLimit?: number;
    /** Result marker/file/directory naming; neutral defaults when omitted. */
    readonly naming?: ResultFileNaming;
    /** Cancellation signal for the whole logical inquiry. */
    readonly signal?: AbortSignal;
    /**
     * Freshness guard evaluated before/after every awaited boundary and before
     * the terminal result. False means stale: the child is cancelled and its
     * outcome can never commit.
     */
    readonly isCurrent: () => boolean;
    /**
     * Consumer payload validation for the parsed result-file JSON object.
     * A `{ valid: false }` with a safe diagnostic is one consumed invalid
     * response, correctable in the same child.
     */
    readonly validate: (payload: unknown) => PayloadValidation<T>;
    /**
     * Inquiry prompt text. `definiteChallengeFeedback` is present only for the
     * reconsideration inquiries. The JSON-encoded result path in a
     * <private_inquiry_result_file> marker is appended to the returned text.
     */
    readonly prompt: (resultFile: string, definiteChallengeFeedback?: string) => string;
    /**
     * Correction text appended to the same child after a consumed invalid
     * response; receives the legacy diagnostic, result path and (when known)
     * a structured rejection. The result-file marker is appended as for `prompt`.
     */
    readonly correction: (error: string, resultFile: string, rejection?: InquiryRejection) => string;
    /**
     * Optional semantic review, invoked at most once and only for the valid
     * initial candidate — never a replacement. Receives a copy of the flat
     * candidate so observer mutation cannot alter the accepted result.
     * Returning a string is a definite challenge whose feedback opens the one
     * reconsideration inquiry; `undefined` releases the original candidate.
     * Whether a candidate kind is reviewable at all is consumer policy,
     * expressed by returning `undefined` from this callback.
     */
    readonly review?: (decision: T) => Promise<string | undefined>;
    /** Exclusive alternative to review. Every valid candidate needs an explicit
     * disposition, including the last. The limit includes the initial round. */
    readonly reviewRounds?: {
        readonly limit: number;
        readonly assess: (decision: T, round: number) => Promise<{
            readonly kind: "accept" | "incomplete";
        } | {
            readonly kind: "reject";
            readonly feedback: string;
        }>;
    };
    /**
     * Optional safe per-response audit; receives a copy of the candidate.
     * A throwing callback is swallowed: it must never add model requests or
     * change decision accounting.
     */
    readonly onResponse?: (observation: PrivateDecisionObservation<T>) => void;
    /**
     * Optional lifecycle notification invoked once immediately before the
     * first authorized prompt of each inquiry, after the child exists. A
     * throwing callback is an execution error: no model request is launched
     * silently afterwards.
     */
    readonly onStarted?: (event: {
        readonly inquiry: "initial" | "reconsideration";
        readonly sessionId: string;
    }) => void;
}
export type PrivateDecisionInput<T = unknown> = Omit<PrivateDecisionOptions<T>, "runtime"> & {
    /** Ready runtime or lazy acquisition for the given one-based whole attempt. */
    readonly runtime: WatchdogRuntime | ((attempt: number) => Promise<WatchdogRuntime>);
};
/** Run a logical inquiry, optionally replacing failed whole attempts. */
export declare function runPrivateDecision<T>(options: PrivateDecisionInput<T>): Promise<PrivateDecisionResult<T>>;
