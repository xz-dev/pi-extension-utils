import type { PrivateSessionEvidence } from "./core.js";
type Phase = "preparing" | "waiting for model" | "tools" | "validating" | "correcting";
type Stream = {
    readonly kind: "thinking" | "writing" | "tool call";
    readonly count: number;
};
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
/** Starts one observer scope per whole attempt; no subscriptions or host UI are owned here. */
export declare function createInquiryProgress(options: InquiryProgressOptions, wholeAttemptLimit: number, cancelled: () => boolean): ((wholeAttempt: number) => {
    close(): void;
    setPhase(next: Phase): void;
    startAnswer(answer: number, answerLimit: number, inquiry: NonNullable<InquiryProgress["inquiry"]>): void;
    event(event: unknown): void;
}) | undefined;
type Width = {
    readonly columns: number;
    truncate(text: string, width: number, ellipsis?: string): string;
};
export declare function formatInquiryProgress(progress: InquiryProgress, options?: {
    readonly label?: string;
    readonly now?: number;
    readonly details?: boolean;
    readonly width?: Width;
}): string;
export declare function inquiryFailureSummary(category: "invalid" | "setup" | "execution"): string;
export declare function formatInquiryFailure(input: {
    readonly summary: string;
    /** Caller-approved final error only. Omit to suppress the preview. */
    readonly error?: string;
    readonly session?: PrivateSessionEvidence;
    readonly columns?: number | undefined;
    readonly text: Pick<Width, "truncate"> & {
        strip(text: string): string;
        wrap(text: string, width: number): string[];
    };
}): string;
export {};
