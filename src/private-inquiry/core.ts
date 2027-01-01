import { type BigIntStats, constants } from "node:fs";
import {
	type FileHandle,
	access,
	lstat,
	mkdir,
	mkdtemp,
	open,
	rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";

import type {
	WatchdogChildSession,
	WatchdogForkInput,
	WatchdogRuntime,
} from "private-inquiry-subagents-runtime/watchdog-runtime";

import { errorMessage, isAbortError, runBoundedAttempts } from "./attempts.js";
import { createInquiryFinalization, type InquiryFinalization } from "./finalization.js";
import { createInquiryProgress, type InquiryProgressOptions } from "./presentation.js";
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
export const RESULT_FILE_TAG = "private_inquiry_result_file";

/** Default result filename inside the per-inquiry private directory. */
export const RESULT_FILE_NAME = "inquiry.json";

/**
 * Default mkdtemp prefix of the per-inquiry private directory: /var/tmp on
 * POSIX (disk-backed, unlike a RAM /tmp), the OS temp dir elsewhere.
 */
export const RESULT_DIR_PREFIX = join(
	process.platform === "win32" ? tmpdir() : "/var/tmp",
	"private-inquiry-",
);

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
export const INVALID_ATTEMPT_LIMIT = 3;

/** Consumer-supplied payload validation result (design D3). */
export type PayloadValidation<T> =
	| { readonly valid: true; readonly value: T }
	| { readonly valid: false; readonly error: string; readonly rejection?: Extract<InquiryRejection, { kind: "schema" }> };

/** Safe per-response observation handed to the optional audit callback. */
export interface PrivateDecisionObservation<T = unknown> {
	/** Which inquiry round produced this response. */
	readonly inquiry: "initial" | "reconsideration";
	/** 1-based consumed-response number inside this inquiry. */
	readonly attempt: number;
	readonly sessionId: string;
	readonly outcome:
		| { readonly kind: "valid"; readonly decision: T }
		| { readonly kind: "invalid"; readonly error: string; readonly rejection?: InquiryRejection };
}

/**
 * Truthful availability of the exact child's native session JSONL after
 * settlement. `available` carries the verified absolute path of a regular,
 * readable file; `unavailable` gives a bounded host-side reason instead of
 * an invented or unverified path. Retained evidence is diagnostic only —
 * never an execution or result authority.
 */
export type PrivateSessionEvidence =
	| {
			readonly kind: "available";
			/** Verified absolute path of the retained native session JSONL. */
			readonly path: string;
			readonly sessionId?: string;
	  }
	| {
			readonly kind: "unavailable";
			readonly reason:
				| "no-session"
				| "missing"
				| "not-regular-file"
				| "unreadable"
				| "not-absolute";
			readonly sessionId?: string;
	  };

/** Terminal result of one logical private inquiry. */
export type PrivateDecisionResult<T = unknown> =
	| {
			readonly kind: "decision";
			readonly decision: T;
			readonly sessionId: string;
			readonly session?: PrivateSessionEvidence;
			/** True when the decision came from the reconsideration inquiry. */
			readonly reconsidered: boolean;
	  }
	| {
			readonly kind: "decision-failed";
			readonly error: string;
			readonly reviewFailure?: "incomplete" | "rejected";
			readonly rejection?: InquiryRejection;
			readonly sessionId: string;
			readonly session?: PrivateSessionEvidence;
			readonly reconsidered: boolean;
	  }
	| {
			readonly kind: "cancelled";
			readonly sessionId?: string;
			readonly session?: PrivateSessionEvidence;
	  }
	| {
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
	readonly prompt: (
		resultFile: string,
		definiteChallengeFeedback?: string,
	) => string;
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
		readonly assess: (decision: T, round: number) => Promise<
			| { readonly kind: "accept" | "incomplete" }
			| { readonly kind: "reject"; readonly feedback: string }
		>;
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

type AttemptOutcome<T> =
	| { readonly kind: "valid"; readonly decision: T }
	| { readonly kind: "invalid"; readonly error: string; readonly rejection: InquiryRejection }
	| { readonly kind: "cancelled" }
	| { readonly kind: "execution-error"; readonly error: string };

/**
 * Inspect the final assistant outcome this prompt appended to the child.
 * Only messages at or after `startIndex` — captured immediately before the
 * prompt — belong to this response; an inherited reply is never borrowed.
 * `none` means the settled prompt produced no own assistant message, so the
 * file (which may hold stale JSON) must not be evaluated as its result.
 * `failed` (`error`/`aborted`) is a typed provider outcome, never a format
 * correction.
 */
function assistantTerminalOutcome(
	child: WatchdogChildSession,
	startIndex: number,
):
	| { readonly kind: "none" }
	| { readonly kind: "ok" }
	| { readonly kind: "failed"; aborted: boolean; error: string } {
	for (let index = child.messages.length - 1; index >= startIndex; index--) {
		const message = child.messages[index];
		if (message?.role !== "assistant") continue;
		const stopReason = (message as { stopReason?: unknown }).stopReason;
		const detail = (message as { errorMessage?: unknown }).errorMessage;
		const errorText = typeof detail === "string" ? detail : undefined;
		if (stopReason === "aborted") {
			return {
				kind: "failed",
				aborted: true,
				error: errorText ?? "aborted",
			};
		}
		if (stopReason === "error") {
			return {
				kind: "failed",
				aborted: false,
				error: errorText ?? "provider error",
			};
		}
		return { kind: "ok" };
	}
	return { kind: "none" };
}

/**
 * Open the designated result file without following a final-component link
 * and pin the descriptor to the regular file the path named. POSIX adds
 * O_NOFOLLOW; Windows has no such flag, so on every platform the opened
 * descriptor must also match the link-free lstat identity (dev/ino). A
 * missing file is created only with O_CREAT|O_EXCL, which never follows a
 * link and fails if anything appeared in its place.
 */
async function openResultFile(
	path: string,
	flags: number,
	mode?: number,
): Promise<FileHandle> {
	let before: BigIntStats | undefined;
	try {
		before = await lstat(path, { bigint: true });
	} catch (error) {
		if (
			(flags & constants.O_CREAT) === 0 ||
			(error as NodeJS.ErrnoException).code !== "ENOENT"
		)
			throw error;
	}
	if (before !== undefined && !before.isFile())
		throw new Error("decision result path is not the designated regular file.");
	const handle = await open(
		path,
		flags |
			(constants.O_NOFOLLOW ?? 0) |
			(constants.O_NONBLOCK ?? 0) |
			(before === undefined ? constants.O_EXCL : 0),
		mode,
	);
	try {
		const after = await handle.stat({ bigint: true });
		if (
			!after.isFile() ||
			(before !== undefined &&
				(after.ino === 0n ||
					after.dev !== before.dev ||
					after.ino !== before.ino))
		)
			throw new Error(
				"decision result path is not the designated regular file.",
			);
		return handle;
	} catch (error) {
		await handle.close().catch(() => {});
		throw error;
	}
}

/**
 * Evaluate the designated result file after a normally settled response.
 * Malformed JSON, non-object JSON, and validator-rejected payloads are
 * model-format errors. Symlink/non-regular targets and filesystem read
 * failures are host execution errors, never repaired here. One complete
 * JSON object is required; payload field semantics stay inside the
 * consumer-supplied `validate`.
 */
async function readResultFile<T>(
	resultFile: string,
	validate: (payload: unknown) => PayloadValidation<T>,
): Promise<Exclude<AttemptOutcome<T>, { kind: "cancelled" }>> {
	// Open without following links and fstat the descriptor: a replaced
	// directory, symlink, or other non-regular path is a host execution
	// failure, not a model-format retry.
	let raw: string;
	try {
		const handle = await openResultFile(resultFile, constants.O_RDONLY);
		try {
			raw = await handle.readFile("utf8");
		} finally {
			await handle.close().catch(() => {});
		}
	} catch (error) {
		return {
			kind: "execution-error",
			error: `result file unreadable: ${errorMessage(error)}`,
		};
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return {
			kind: "invalid",
			error: "decision result file does not contain one complete JSON object.",
			rejection: { kind: "invalid-payload" },
		};
	}
	const validation = validate(parsed);
	return validation.valid
		? { kind: "valid", decision: validation.value }
		: { kind: "invalid", error: validation.error, rejection: validation.rejection ?? { kind: "schema" } };
}

/** Observer copy of a flat candidate; primitives are already immutable. */
function shallowCopy<T>(value: T): T {
	if (typeof value !== "object" || value === null) return value;
	return (Array.isArray(value) ? [...value] : { ...value }) as T;
}

/** Append the actual result-file marker to host callback text. */
function withResultMarker(text: string, resultFile: string, tag: string): string {
	return `${text}\n\n<${tag}>${JSON.stringify(resultFile)}</${tag}>`;
}

// Inspect structured causes only. Messages can contain arbitrary provider text.
function forkSizeLimit(error: unknown): boolean {
	try {
		const seen = new Set<unknown>();
		while (error instanceof Error && !seen.has(error)) {
			const { code } = error as NodeJS.ErrnoException;
			if (code === "ERR_STRING_TOO_LONG" || code === "ERR_FS_FILE_TOO_LARGE" || code === "ERR_BUFFER_TOO_LARGE") return true;
			seen.add(error);
			error = error.cause;
		}
	} catch { /* A throwing getter cannot change the ordinary retry policy. */ }
	return false;
}

/** Run a logical inquiry, optionally replacing failed whole attempts. */
export async function runPrivateDecision<T>(
	options: PrivateDecisionInput<T>,
): Promise<PrivateDecisionResult<T>> {
	const { runtime, wholeAttemptLimit = 1, fork, reviewRounds } = options;
	if (reviewRounds && (options.review || !Number.isSafeInteger(reviewRounds.limit) || reviewRounds.limit < 1 || wholeAttemptLimit !== 1)) {
		throw new RangeError("reviewRounds requires a positive safe limit, no legacy review and one whole attempt");
	}
	const cancelled = () => options.signal?.aborted === true || !options.isCurrent();
	const startProgress = createInquiryProgress(options, wholeAttemptLimit, cancelled);
	const finalization = createInquiryFinalization();
	if (wholeAttemptLimit === 1 && typeof runtime !== "function") {
		const progress = cancelled() ? undefined : startProgress?.(1);
		try {
			return await runWholeAttempt(options, runtime, finalization, undefined, progress);
		} finally {
			progress?.close();
		}
	}
	const budget = fork.profile?.kind === "read-only-evidence"
		? { remaining: fork.profile.maxHelperCalls ?? 10 }
		: undefined;
	return runBoundedAttempts<PrivateDecisionResult<T>>({
		limit: wholeAttemptLimit,
		cancelled,
		cancel: (settled) => ({ kind: "cancelled", ...(settled?.sessionId === undefined ? {} : { sessionId: settled.sessionId }) }),
		retry: (result) => result.kind === "decision-failed" || (result.kind === "execution-error" && !result.forkSizeLimit),
		async run(attempt) {
			const progress = startProgress?.(attempt);
			try {
				const ready = typeof runtime === "function" ? await runtime(attempt) : runtime;
				if (cancelled()) return { kind: "cancelled" };
				return await runWholeAttempt(options, ready, finalization, { budget }, progress);
			} catch (error) {
				if (cancelled() || isAbortError(error)) return { kind: "cancelled" };
				return {
					kind: "execution-error",
					stage: "setup",
					error: errorMessage(error),
					session: { kind: "unavailable", reason: "no-session" },
				};
			} finally {
				progress?.close();
			}
		},
	});
}

/** One owned child and private result location, including their cleanup. */
async function runWholeAttempt<T>(
	options: PrivateDecisionInput<T>,
	runtime: WatchdogRuntime,
	finalization: InquiryFinalization,
	retrying?: { budget: { remaining: number } | undefined },
	progress?: ReturnType<NonNullable<ReturnType<typeof createInquiryProgress>>>,
): Promise<PrivateDecisionResult<T>> {
	const { signal } = options;
	const cancelled = (): boolean =>
		signal?.aborted === true || !options.isCurrent();
	const attemptLimit = options.invalidAttemptLimit ?? INVALID_ATTEMPT_LIMIT;
	const resultTag = options.naming?.tag ?? RESULT_FILE_TAG;

	// Owned private resources: exactly one temp dir, created and removed here.
	let dir: string;
	try {
		dir = await mkdtemp(options.naming?.dirPrefix ?? RESULT_DIR_PREFIX);
	} catch (error) {
		// No fork can exist yet: report explicit no-session evidence.
		return {
			kind: "execution-error",
			error: `private decision directory: ${errorMessage(error)}`,
			stage: "setup",
			session: { kind: "unavailable", reason: "no-session" },
		};
	}
	const agentDir = join(dir, "agent");
	const resultFile = join(dir, options.naming?.fileName ?? RESULT_FILE_NAME);
	let child: WatchdogChildSession | undefined;
	let abortRequested = false;
	// The exact fork locator, captured as soon as the runtime boundary knows
	// it — from the returned child or a setup error thrown after the fork
	// JSONL was created. Never inferred from sessionId or a naming guess.
	let knownSessionFile: string | undefined;
	let sessionCreated = false;

	const captureSessionFile = (file: unknown): void => {
		if (typeof file === "string" && file.length > 0) {
			knownSessionFile = file;
			sessionCreated = true;
		}
	};

	const abortChild = async (): Promise<void> => {
		if (child === undefined || abortRequested) return;
		abortRequested = true;
		try {
			await child.abort();
		} catch {
			// Abort is best-effort; result authority is already revoked.
		}
	};

	const onSignalAbort = (): void => {
		void abortChild();
	};
	signal?.addEventListener("abort", onSignalAbort, { once: true });

	const cleanup = async (): Promise<void> => {
		// Drain/cancel the exact child, then remove only the owned temp dir.
		await abortChild();
		if (child !== undefined) {
			try {
				await child.dispose();
			} catch {
				// Disposal failure must not mask the terminal result.
			}
			if (retrying?.budget !== undefined) {
				let spent: number | undefined;
				try {
					spent = child.helperCalls;
				} catch {
					// Unknown accounting must not replenish the allowance.
				}
				retrying.budget.remaining = spent !== undefined && Number.isSafeInteger(spent) && spent >= 0
					? Math.max(0, retrying.budget.remaining - spent)
					: 0;
			}
		}
		await rm(dir, { recursive: true, force: true }).catch(() => {});
	};

	const resetResultFile = async (): Promise<string | undefined> => {
		// Initialize {} through a no-follow descriptor pinned by fstat. An
		// unexpected replacement (directory, link, non-regular node) is a
		// filesystem failure, not a format retry: it is reported, never
		// repaired or deleted here.
		try {
			const handle = await openResultFile(
				resultFile,
				constants.O_WRONLY | constants.O_CREAT,
				0o600,
			);
			try {
				await handle.truncate(0);
				await handle.writeFile("{}", "utf8");
			} finally {
				await handle.close().catch(() => {});
			}
			return undefined;
		} catch (error) {
			return `result file initialization: ${errorMessage(error)}`;
		}
	};

	const runDecision = async (): Promise<PrivateDecisionResult<T>> => {
		// Initialize the result file to {} before the first attempt.
		const initError = await resetResultFile();
		if (initError !== undefined) {
			return { kind: "execution-error", stage: "setup", error: initError };
		}

		try {
			await mkdir(agentDir, { recursive: true, mode: 0o700 });
		} catch (error) {
			return {
				kind: "execution-error",
				error: `private agent directory: ${errorMessage(error)}`,
				stage: "setup",
			};
		}
		if (cancelled()) return { kind: "cancelled" };
		const forkSignal = signal && options.fork.signal && signal !== options.fork.signal
			? AbortSignal.any([signal, options.fork.signal])
			: signal ?? options.fork.signal;
		try {
			child = await runtime.fork({
				...options.fork,
				...(forkSignal && { signal: forkSignal }),
				finishOnHelperExhaustion: options.fork.profile?.kind === "read-only-evidence",
				...(retrying?.budget === undefined ? {} : {
					profile: { ...options.fork.profile, kind: "read-only-evidence", maxHelperCalls: retrying.budget.remaining },
				}),
				agentDir,
				resultFile,
			});
		} catch (error) {
			// Abort reasons are caller-owned and may have throwing getters or mimic a setup error.
			if (forkSignal?.aborted && error === forkSignal.reason) return { kind: "cancelled" };
			try {
				if (typeof error === "object" && error !== null && (error as { name?: unknown }).name === "WatchdogForkSetupError") {
					captureSessionFile((error as { sessionFile?: unknown }).sessionFile);
				}
			} catch { /* Unreadable evidence must not mask cancellation or the setup failure. */ }
			if (cancelled() || forkSignal?.aborted || isAbortError(error)) return { kind: "cancelled" };
			return {
				kind: "execution-error",
				error: `private fork: ${errorMessage(error)}`,
				stage: "setup",
				...(forkSizeLimit(error) && { forkSizeLimit: true }),
			};
		}
		captureSessionFile(child.sessionFile);
		const sessionId = child.sessionId;
		if (retrying && cancelled()) return { kind: "cancelled", sessionId };
		const ownedChild = child;

		/**
		 * One attempt = prompt the child once, then evaluate its own final
		 * assistant outcome before trusting the file. Aborted/errored provider
		 * outcomes and cancelled/stale attempts are typed failures, never
		 * format corrections.
		 */
		const attempt = async (text: string): Promise<AttemptOutcome<T> | { kind: "work-exhausted" }> => {
			if (cancelled()) return { kind: "cancelled" };
			const startIndex = ownedChild.messages.length;
			let promptError: unknown;
			let observing = true;
			let unsubscribe: (() => void) | undefined;
			if (progress) {
				try {
					unsubscribe = ownedChild.subscribe((event) => {
						if (!observing) return;
						try { progress.event(event); } catch { /* Optional presentation. */ }
					});
				} catch { /* A child without a usable observer still runs. */ }
			}
			try {
				await ownedChild.prompt(withResultMarker(text, resultFile, resultTag));
			} catch (error) {
				promptError = error;
			} finally {
				observing = false;
				try { unsubscribe?.(); } catch { /* Does not change prompt settlement. */ }
			}
			const outcome = assistantTerminalOutcome(ownedChild, startIndex);
			if (
				cancelled() ||
				abortRequested ||
				(outcome.kind === "failed" && outcome.aborted) ||
				isAbortError(promptError)
			) {
				return { kind: "cancelled" };
			}
			if (promptError !== undefined) {
				return {
					kind: "execution-error",
					error: errorMessage(promptError),
				};
			}
			if (outcome.kind === "failed") {
				return { kind: "execution-error", error: outcome.error };
			}
			if (outcome.kind === "none") {
				// No own completed assistant message: the file (possibly stale
				// JSON or an inherited reply) must not supply a result.
				return {
					kind: "execution-error",
					error: "the prompt settled without an own completed response.",
				};
			}
			if (ownedChild.workExhausted) return { kind: "work-exhausted" };
			// Normally settled own response; admitted writes already completed.
			// The runner's concrete format diagnostic beats generic {}
			// field validation; provider/host throws stay execution errors.
			progress?.setPhase("validating");
			const rejection = ownedChild.attemptRejection;
			const diagnostic = ownedChild.attemptError;
			if (rejection !== undefined || typeof diagnostic === "string") {
				return { kind: "invalid", error: diagnostic ?? "The result submission was rejected.", rejection: { kind: rejection ?? "unknown" } };
			}
			return readResultFile(resultFile, options.validate);
		};

		const submit = async (text: string) => {
			if (cancelled()) return { kind: "cancelled" } as const;
			// Reset only after the preceding response and its writes have settled.
			const initError = await resetResultFile();
			if (initError !== undefined) return { kind: "execution-error", error: initError } as const;
			return attempt(text);
		};

		const finish = async (): Promise<AttemptOutcome<T>> => {
			const window = finalization.open();
			const instruction = "The evidence allowance is exhausted. Use the evidence already collected and write the result now to the designated result file. Do not call other tools.";
			let outcome: Extract<AttemptOutcome<T>, { kind: "invalid" }> = {
				kind: "invalid",
				error: "The private inquiry did not submit a result after using its evidence allowance.",
				rejection: { kind: "missing-submission" },
			};
			for (let round = window?.next(); round !== undefined; round = window?.next()) {
				const response = await submit(round === 1 ? instruction : `${instruction}\n\n${options.correction(outcome.error, resultFile, outcome.rejection)}`);
				if (response.kind === "work-exhausted") return { kind: "execution-error", error: "The child reported new evidence work during finalization." };
				// Negotiated submissions count even the first invalid post-lookup answer.
				if (options.reviewRounds || response.kind !== "invalid") return response;
				outcome = response;
			}
			return outcome;
		};

		/**
		 * One inquiry = at most `attemptLimit` consumed responses in the same
		 * child. Corrections append host text to that child; the file is reset
		 * to `{}` before the next authorized attempt.
		 */
		const runInquiry = async (
			inquiry: "initial" | "reconsideration",
			challengeFeedback?: string,
		): Promise<
			| { readonly kind: "decision"; decision: T }
			| { readonly kind: "decision-failed"; error: string; rejection?: InquiryRejection }
			| { readonly kind: "cancelled" }
			| { readonly kind: "execution-error"; error: string }
		> => {
			const initialPrompt = options.prompt(resultFile, challengeFeedback);
			// A failing start hook must prevent the first request.
			try {
				options.onStarted?.({ inquiry, sessionId });
			} catch (error) {
				return { kind: "execution-error", error: errorMessage(error) };
			}
			if (cancelled()) return { kind: "cancelled" };
			if (!(attemptLimit > 0)) return { kind: "decision-failed", error: "invalid decision" };
			const final = await runBoundedAttempts<AttemptOutcome<T>>({
				limit: Math.ceil(attemptLimit),
				cancelled,
				cancel: () => ({ kind: "cancelled" }),
				retry: ({ kind }) => kind === "invalid",
				async run(ordinal, previous) {
					const text = previous?.kind === "invalid" ? options.correction(previous.error, resultFile, previous.rejection) : initialPrompt;
					if (cancelled()) return { kind: "cancelled" };
					progress?.startAnswer(ordinal, Math.ceil(attemptLimit), inquiry);
					const response = await submit(text);
					const outcome = response.kind === "work-exhausted" ? await finish() : response;
					if (outcome.kind === "invalid" || outcome.kind === "valid") {
						try {
							options.onResponse?.({
								inquiry,
								attempt: ordinal,
								sessionId,
								outcome: outcome.kind === "valid"
									? { kind: "valid", decision: shallowCopy(outcome.decision) }
									: { kind: "invalid", error: outcome.error, rejection: { ...outcome.rejection } },
							});
						} catch {
							// Audit failure never changes accounting or adds requests.
						}
					}
					return outcome;
				},
			});
			if (final.kind === "valid") return { kind: "decision", decision: shallowCopy(final.decision) };
			if (final.kind === "invalid") return { kind: "decision-failed", error: final.error, rejection: final.rejection };
			return final;
		};

		const initial = await runInquiry("initial");
		if (initial.kind === "cancelled") {
			return { kind: "cancelled", sessionId };
		}
		if (initial.kind === "execution-error") {
			return {
				kind: "execution-error",
				error: initial.error,
				sessionId,
			};
		}
		if (initial.kind === "decision-failed") {
			return {
				kind: "decision-failed",
				error: initial.error,
				...(initial.rejection === undefined ? {} : { rejection: initial.rejection }),
				sessionId,
				reconsidered: false,
			};
		}

		let candidate = initial.decision;
		let reconsidered = false;

		const rounds = options.reviewRounds;
		const limit = rounds?.limit ?? (options.review ? 1 : 0);
		for (let round = 1; round <= limit; round++) {
			if (cancelled()) return { kind: "cancelled", sessionId };
			let feedback: string | undefined;
			if (rounds) {
				let assessment;
				try {
					assessment = await rounds.assess(shallowCopy(candidate), round);
				} catch {
					assessment = undefined;
				}
				if (cancelled()) return { kind: "cancelled", sessionId };
				if (assessment?.kind === "accept") break;
				if (assessment?.kind !== "reject" || typeof assessment.feedback !== "string" || !assessment.feedback.trim()) {
					return { kind: "decision-failed", error: "Incomplete review", reviewFailure: "incomplete", sessionId, reconsidered };
				}
				if (round === limit) {
					return { kind: "decision-failed", error: "Review limit reached", reviewFailure: "rejected", sessionId, reconsidered };
				}
				feedback = assessment.feedback;
			} else {
				try {
					feedback = await options.review?.(shallowCopy(candidate));
				} catch {
					// Preserve the legacy review callback's release-on-error behavior.
					feedback = undefined;
				}
			}
			if (cancelled()) return { kind: "cancelled", sessionId };
			if (feedback !== undefined) {
				// Each replacement has its own response allowance in the
				// same child; the superseded candidate never commits.
				const second = await runInquiry("reconsideration", feedback);
				if (second.kind === "cancelled") {
					return { kind: "cancelled", sessionId };
				}
				if (second.kind === "execution-error") {
					return {
						kind: "execution-error",
						error: second.error,
						sessionId,
					};
				}
				if (second.kind === "decision-failed") {
					return {
						kind: "decision-failed",
						error: second.error,
						...(second.rejection === undefined ? {} : { rejection: second.rejection }),
						sessionId,
						reconsidered: true,
					};
				}
				candidate = second.decision;
				reconsidered = true;
			}
		}

		if (cancelled()) return { kind: "cancelled", sessionId };
		return {
			kind: "decision",
			decision: candidate,
			sessionId,
			reconsidered,
		};
	};

	let result: PrivateDecisionResult<T>;
	try {
		if (cancelled()) {
			result = { kind: "cancelled" };
		} else {
			result = await runDecision();
		}
	} catch (error) {
		if (!retrying) throw error;
		result = cancelled() || isAbortError(error)
			? { kind: "cancelled" }
			: {
					kind: "execution-error",
					error: errorMessage(error),
					...(child === undefined ? { stage: "setup" } : { sessionId: child.sessionId }),
			  };
	} finally {
		signal?.removeEventListener("abort", onSignalAbort);
		// Cancellation stays live through cleanup; currentness is rechecked
		// after this awaited boundary before any decision/failure can commit.
		await cleanup();
	}
	if (
		(result.kind === "decision" || result.kind === "decision-failed") &&
		cancelled()
	) {
		return { kind: "cancelled", sessionId: result.sessionId };
	}
	// Verify the known locator after settlement/disposal: only an absolute,
	// regular, readable retained JSONL is advertised as available. Any
	// verification failure degrades to a bounded unavailable reason and can
	// never alter the terminal outcome.
	result = {
		...result,
		session: await verifySessionEvidence(knownSessionFile, {
			created: sessionCreated,
			sessionId: result.sessionId,
		}),
	};
	return result;
}

/**
 * Post-settlement availability check for the exact child's native JSONL.
 * Read-only lstat/access: never deletes, repairs or replaces evidence, and
 * a filesystem failure downgrades to `unavailable` rather than throwing.
 */
async function verifySessionEvidence(
	file: string | undefined,
	context: { readonly created: boolean; readonly sessionId?: string },
): Promise<PrivateSessionEvidence> {
	const sessionId = context.sessionId;
	if (file === undefined) {
		return {
			kind: "unavailable",
			reason: context.created ? "unreadable" : "no-session",
			...(sessionId === undefined ? {} : { sessionId }),
		};
	}
	if (!isAbsolute(file)) {
		return {
			kind: "unavailable",
			reason: "not-absolute",
			...(sessionId === undefined ? {} : { sessionId }),
		};
	}
	try {
		// lstat: a symlink substituted for the child locator is rejected as
		// non-regular instead of being followed into another session file.
		if (!(await lstat(file)).isFile()) {
			return {
				kind: "unavailable",
				reason: "not-regular-file",
				...(sessionId === undefined ? {} : { sessionId }),
			};
		}
		await access(file, constants.R_OK);
	} catch (error) {
		return {
			kind: "unavailable",
			reason:
				(error as NodeJS.ErrnoException).code === "ENOENT"
					? "missing"
					: "unreadable",
			...(sessionId === undefined ? {} : { sessionId }),
		};
	}
	return {
		kind: "available",
		path: file,
		...(sessionId === undefined ? {} : { sessionId }),
	};
}
