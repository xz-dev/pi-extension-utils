import { type InquiryFinalization } from "./private-inquiry/finalization.js";
import { type InquiryProgressOptions } from "./private-inquiry/presentation.js";
import type { InquiryRejection } from "./private-inquiry/rejection.js";
export { formatInquiryFailure, formatInquiryProgress, inquiryFailureSummary, type InquiryProgress, type InquiryProgressOptions } from "./private-inquiry/presentation.js";
export { buildInquiryCorrection, describeInquiryRejection, type InquiryRejection } from "./private-inquiry/rejection.js";
export type MemoryPrivateInquiryResult<T> = {
    readonly kind: "decision";
    readonly decision: T;
} | {
    readonly kind: "invalid";
    readonly error: string;
    readonly rejection?: InquiryRejection;
} | {
    readonly kind: "setup-error" | "execution-error";
    readonly error: string;
} | {
    readonly kind: "cancelled";
};
/** The caller opens, validates and settles a fresh memory child for each attempt. */
export declare function runMemoryPrivateInquiry<T>(options: InquiryProgressOptions & {
    readonly wholeAttemptLimit?: number;
    readonly signal?: AbortSignal;
    readonly isCurrent?: () => boolean;
    readonly runAttempt: (attempt: number, previousInvalid: InquiryRejection | undefined, finalization: InquiryFinalization) => Promise<MemoryPrivateInquiryResult<T>>;
}): Promise<MemoryPrivateInquiryResult<T>>;
