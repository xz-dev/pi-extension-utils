import { stripTerminalSequences, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";
import { describe, expect, it, vi } from "vitest";

import { buildInquiryCorrection, formatInquiryFailure, formatInquiryProgress, runMemoryPrivateInquiry, type InquiryRejection } from "../src/private-inquiry-feedback.js";
import { createInquiryProgress } from "../src/private-inquiry/presentation.js";

describe("in-memory private inquiry", () => {
	it("passes invalid-result feedback only to the next authorized fresh child", async () => {
		const received: Array<[number, InquiryRejection | undefined, number]> = [];
		let remaining = 10;
		const result = await runMemoryPrivateInquiry<string>({
			wholeAttemptLimit: 3,
			async runAttempt(attempt, correction) {
				received.push([attempt, correction, remaining]);
				if (attempt === 1) {
					remaining -= 8;
					return { kind: "invalid", error: "Missing disposition for q1", rejection: { kind: "schema", item: "q1" } };
				}
				return { kind: "decision", decision: "accepted" };
			},
		});
		expect(result).toEqual({ kind: "decision", decision: "accepted" });
		expect(received).toEqual([[1, undefined, 10], [2, { kind: "schema", item: "q1" }, 2]]);
	});

	it("does not turn a setup or provider error into a correction or retry by default", async () => {
		const runAttempt = vi.fn(async () => {
			throw new Error("provider unavailable");
		});
		const result = await runMemoryPrivateInquiry({ runAttempt });
		expect(result).toEqual({ kind: "execution-error", error: "provider unavailable" });
		expect(runAttempt).toHaveBeenCalledExactlyOnceWith(1, undefined, expect.objectContaining({ open: expect.any(Function) }));
	});

	it("lets one memory child finish with its existing evidence and local rejection feedback", async () => {
		const children: string[][] = [];
		const result = await runMemoryPrivateInquiry({
			wholeAttemptLimit: 2,
			async runAttempt(_attempt, _rejection, finalization) {
				const child = ["original evidence"];
				children.push(child);
				const window = finalization.open();
				if (window?.next() !== 1) throw new Error("First finalization round missing");
				child.push("submit now");
				child.push(buildInquiryCorrection({ kind: "missing-submission" }, { kind: "tool", tool: "submit_question_audit" }));
				if (window.next() !== 2) throw new Error("Correction round missing");
				return { kind: "decision", decision: "validated" };
			},
		});
		expect(result).toEqual({ kind: "decision", decision: "validated" });
		expect(children).toEqual([["original evidence", "submit now", expect.stringContaining("Call submit_question_audit alone")]]);
	});

	it("uses generic feedback for older adapters without echoing the old error", async () => {
		let prompt = "";
		await runMemoryPrivateInquiry({
			wholeAttemptLimit: 2,
			async runAttempt(_attempt, rejection) {
				if (rejection === undefined) return { kind: "invalid", error: "DO-NOT-ECHO" };
				prompt = buildInquiryCorrection(rejection, { kind: "tool", tool: "submit_question_audit" });
				return { kind: "decision", decision: true };
			},
		});
		expect(prompt).toContain("Call submit_question_audit alone");
		expect(prompt).not.toContain("DO-NOT-ECHO");
	});

	it("keeps schema corrections specific without rendering arbitrary detail", () => {
		const submission = { kind: "file" } as const;
		expect(buildInquiryCorrection({ kind: "schema", issue: "missing", field: "next_step" }, submission)).toContain("Missing next_step.");
		expect(buildInquiryCorrection({ kind: "schema", issue: "invalid", item: "#31", field: "sources", reference: "msg:a1" }, submission)).toContain("Invalid #31.sources. Rejected reference: msg:a1.");
		expect(buildInquiryCorrection({ kind: "schema", field: "sources", reference: "raw arguments\nunsafe" }, submission)).not.toContain("raw arguments");
	});

	it("revokes a settled attempt before correction or result handoff", async () => {
		const abort = new AbortController();
		const runAttempt = vi.fn(async () => {
			await Promise.resolve();
			abort.abort();
			return { kind: "invalid", error: "invalid" } as const;
		});
		const result = await runMemoryPrivateInquiry({ wholeAttemptLimit: 3, signal: abort.signal, runAttempt });
		expect(result).toEqual({ kind: "cancelled" });
		expect(runAttempt).toHaveBeenCalledTimes(1);
	});
});

const terminal = { strip: stripTerminalSequences, truncate: truncateToWidth, wrap: wrapTextWithAnsi };

describe("private inquiry presentation", () => {
	it("prioritizes phase and both counters without ever exposing content or late events", () => {
		const states: import("../src/private-inquiry-feedback.js").InquiryProgress[] = [];
		const start = createInquiryProgress({ onProgress(state) {
			states.push(state);
			throw new Error("renderer unavailable");
		} }, 3, () => false)!;
		const child1 = start(1);
		child1.startAnswer(1, 3, "initial");
		child1.event({ type: "tool_execution_start", toolCallId: "id", toolName: "read", arguments: "PRIVATE" });
		child1.event({ type: "tool_execution_end", toolCallId: "id" });
		child1.event({ type: "auto_retry_start" });
		expect(states.at(-1)?.answer).toBe(1);
		child1.startAnswer(2, 3, "initial");
		child1.event({ type: "message_update", message: { role: "assistant" }, assistantMessageEvent: { type: "thinking_delta", delta: "PRIVATE" } });
		const correcting = states.at(-1)!;
		expect(correcting).toMatchObject({ wholeAttempt: 1, answer: 2, phase: "correcting", stream: { kind: "thinking", count: 7 } });
		expect(JSON.stringify(states)).not.toContain("PRIVATE");
		const child2 = start(2);
		child1.setPhase("validating");
		expect(states.at(-1)).toMatchObject({ wholeAttempt: 2, phase: "preparing", startedAt: correcting.startedAt, operation: correcting.operation });
		child2.close();
		child2.setPhase("validating");
		expect(states.at(-1)?.phase).toBe("preparing");
		expect(formatInquiryProgress(correcting, { label: "TODO audit", now: correcting.startedAt + 18_000, details: true })).toContain("child 1/3, answer 2/3 | 18s");
		expect(formatInquiryProgress(correcting, { label: "TODO audit", width: { columns: 48, truncate: truncateToWidth } })).toBe("TODO audit | correcting | child 1/3, answer 2/3");
		expect(formatInquiryProgress(correcting, { label: "TODO audit", width: { columns: 36, truncate: truncateToWidth } })).toBe("TODO audit | correcting | C1/3 A2/3");
	});

	it("bounds only the permitted final error, leaving the exact path copyable", () => {
		const path = `/var/tmp/${"exact-final/".repeat(20)}child.jsonl`;
		const session = { kind: "available", path } as const;
		const error = `\u001b[31m${"宽字符 error ".repeat(25)}\nthird line`;
		const warning = formatInquiryFailure({ summary: "TODO audit failed", error, session, columns: 24, text: terminal });
		const [summary, first, second, evidence, extra] = warning.split("\n");
		expect(summary).toBe("TODO audit failed");
		expect(first).toMatch(/^Last error:/);
		expect(second).toMatch(/…$/);
		expect(Math.max(visibleWidth(first!), visibleWidth(second!))).toBeLessThanOrEqual(22);
		expect(evidence).toBe(`Private session JSONL retained: ${path}`);
		expect(extra).toBeUndefined();
		const fallback = formatInquiryFailure({ summary: "failed", error, columns: Number.NaN, text: terminal });
		expect(fallback).toBe(formatInquiryFailure({ summary: "failed", error, columns: 80, text: terminal }));
		expect(formatInquiryFailure({ summary: "failed", session, text: terminal })).not.toContain("Last error:");
		expect(formatInquiryFailure({ summary: "setup failed", session: { kind: "unavailable", reason: "no-session" }, text: terminal })).toBe("setup failed\nNo private session was created.");
	});
});
