import { errorMessage, isAbortError, runBoundedAttempts } from "./private-inquiry/attempts.js";
import { createInquiryFinalization } from "./private-inquiry/finalization.js";
import { createInquiryProgress } from "./private-inquiry/presentation.js";
export { formatInquiryFailure, formatInquiryProgress, inquiryFailureSummary } from "./private-inquiry/presentation.js";
export { buildInquiryCorrection, describeInquiryRejection } from "./private-inquiry/rejection.js";
/** The caller opens, validates and settles a fresh memory child for each attempt. */
export function runMemoryPrivateInquiry(options) {
    const limit = options.wholeAttemptLimit ?? 1;
    const finalization = createInquiryFinalization();
    const cancelled = () => options.signal?.aborted === true || options.isCurrent?.() === false;
    const startProgress = createInquiryProgress(options, limit, cancelled);
    return runBoundedAttempts({
        limit,
        cancelled,
        cancel: () => ({ kind: "cancelled" }),
        retry: ({ kind }) => kind !== "decision" && kind !== "cancelled",
        async run(attempt, previous) {
            const progress = startProgress?.(attempt);
            try {
                return await options.runAttempt(attempt, previous?.kind === "invalid" ? previous.rejection ?? { kind: "unknown" } : undefined, finalization);
            }
            catch (error) {
                return isAbortError(error) ? { kind: "cancelled" } : { kind: "execution-error", error: errorMessage(error) };
            }
            finally {
                progress?.close();
            }
        },
    });
}
