import { errorMessage, isAbortError, runBoundedAttempts } from "./private-inquiry/attempts.js";
import { createInquiryFinalization, type InquiryFinalization } from "./private-inquiry/finalization.js";
import { createInquiryProgress, type InquiryProgressOptions } from "./private-inquiry/presentation.js";
import type { InquiryRejection } from "./private-inquiry/rejection.js";

export { formatInquiryFailure, formatInquiryProgress, inquiryFailureSummary, type InquiryProgress, type InquiryProgressOptions } from "./private-inquiry/presentation.js";

export { buildInquiryCorrection, describeInquiryRejection, type InquiryRejection } from "./private-inquiry/rejection.js";

export type MemoryPrivateInquiryResult<T> =
	| { readonly kind: "decision"; readonly decision: T }
	| { readonly kind: "invalid"; readonly error: string; readonly rejection?: InquiryRejection }
	| { readonly kind: "setup-error" | "execution-error"; readonly error: string }
	| { readonly kind: "cancelled" };

/** The caller opens, validates and settles a fresh memory child for each attempt. */
export function runMemoryPrivateInquiry<T>(options: InquiryProgressOptions & {
	readonly wholeAttemptLimit?: number;
	readonly signal?: AbortSignal;
	readonly isCurrent?: () => boolean;
	readonly runAttempt: (attempt: number, previousInvalid: InquiryRejection | undefined, finalization: InquiryFinalization) => Promise<MemoryPrivateInquiryResult<T>>;
}): Promise<MemoryPrivateInquiryResult<T>> {
	const limit = options.wholeAttemptLimit ?? 1;
	const finalization = createInquiryFinalization();
	const cancelled = () => options.signal?.aborted === true || options.isCurrent?.() === false;
	const startProgress = createInquiryProgress(options, limit, cancelled);
	return runBoundedAttempts<MemoryPrivateInquiryResult<T>>({
		limit,
		cancelled,
		cancel: () => ({ kind: "cancelled" }),
		retry: ({ kind }) => kind !== "decision" && kind !== "cancelled",
		async run(attempt, previous) {
			const progress = startProgress?.(attempt);
			try {
				return await options.runAttempt(attempt, previous?.kind === "invalid" ? previous.rejection ?? { kind: "unknown" } : undefined, finalization);
			} catch (error) {
				return isAbortError(error) ? { kind: "cancelled" } : { kind: "execution-error", error: errorMessage(error) };
			} finally {
				progress?.close();
			}
		},
	});
}
