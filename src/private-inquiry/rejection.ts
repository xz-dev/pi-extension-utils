import type { WatchdogRejectionKind } from "private-inquiry-subagents-runtime/watchdog-runtime";

export type InquiryRejection =
	| { readonly kind: WatchdogRejectionKind | "invalid-payload" | "unknown" }
	| {
			readonly kind: "schema";
			readonly issue?: "missing" | "invalid" | "unexpected";
			readonly field?: string;
			readonly item?: string;
			readonly reference?: string;
	  };

const descriptions: Record<InquiryRejection["kind"], string> = {
	"missing-submission": "No result was submitted.",
	"mixed-submission": "The result submission was mixed with another tool call; none of those calls ran.",
	"multiple-submissions": "More than one result submission was requested; none ran.",
	"forbidden-tool": "The response requested a tool that is unavailable to this review; no call in that batch ran.",
	"wrong-destination": "The write did not target the designated result file; it did not run.",
	"invalid-arguments": "The result submission had invalid tool arguments; it did not run.",
	"duplicate-evidence": "The evidence batch contained duplicate calls; none ran.",
	"evidence-budget": "The evidence batch exceeded the remaining allowance; none of its calls ran.",
	"truncated-response": "The model response ended before submitting a complete result.",
	"invalid-payload": "The result file did not contain one complete JSON object.",
	"schema": "The submitted result did not match the required schema.",
	"unknown": "The previous response did not submit an acceptable result.",
};

const identifier = (value: string | undefined) => value !== undefined && /^[\w.:#-]{1,64}$/.test(value) ? value : undefined;

/** Project only an admitted reason and bounded consumer-owned identifiers. */
export function describeInquiryRejection(rejection: InquiryRejection): string {
	const reason = Object.hasOwn(descriptions, rejection.kind) ? descriptions[rejection.kind] : descriptions.unknown;
	if (rejection.kind !== "schema") return reason;
	const location = [identifier(rejection.item), identifier(rejection.field)].filter(Boolean).join(".");
	if (!location) return reason;
	const reference = identifier(rejection.reference);
	const detail = rejection.issue === "missing" ? `Missing ${location}.`
		: rejection.issue === "unexpected" ? `Unexpected ${location}.`
		: rejection.issue === "invalid" ? `Invalid ${location}.` : `Check ${location}.`;
	return `${reason} ${detail}${reference ? ` Rejected reference: ${reference}.` : ""}`;
}

/** The file-mode runner adds its usual owned result-file marker to this text. */
export function buildInquiryCorrection(rejection: InquiryRejection | undefined, submission:
	| { readonly kind: "file"; readonly schemaReminder?: string }
	| { readonly kind: "tool"; readonly tool: string; readonly schemaReminder?: string },
): string {
	const action = submission.kind === "file"
		? "Call write alone to write the complete result at the designated result path; do not submit a text reply."
		: `Call ${submission.tool} alone with the complete result; do not submit a text reply.`;
	return [describeInquiryRejection(rejection ?? { kind: "unknown" }), action, submission.schemaReminder].filter(Boolean).join("\n");
}
