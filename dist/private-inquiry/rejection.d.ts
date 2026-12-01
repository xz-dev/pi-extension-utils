import type { WatchdogRejectionKind } from "private-inquiry-subagents-runtime/watchdog-runtime";
export type InquiryRejection = {
    readonly kind: WatchdogRejectionKind | "invalid-payload" | "unknown";
} | {
    readonly kind: "schema";
    readonly issue?: "missing" | "invalid" | "unexpected";
    readonly field?: string;
    readonly item?: string;
    readonly reference?: string;
};
/** Project only an admitted reason and bounded consumer-owned identifiers. */
export declare function describeInquiryRejection(rejection: InquiryRejection): string;
/** The file-mode runner adds its usual owned result-file marker to this text. */
export declare function buildInquiryCorrection(rejection: InquiryRejection | undefined, submission: {
    readonly kind: "file";
    readonly schemaReminder?: string;
} | {
    readonly kind: "tool";
    readonly tool: string;
    readonly schemaReminder?: string;
}): string;
