import { describe, expect, it } from "vitest";
import { createRequestProgress, formatRequestPhase, observeRequestDispatch } from "../../src/transport/progress.js";

describe("request progress", () => {
	it("distinguishes waiting for the gateway, waiting for model output, and a new attempt", () => {
		const labels: string[] = [];
		const progress = createRequestProgress((phase, transport) => labels.push(formatRequestPhase(phase, transport)));
		progress.report("request");
		progress.report("connecting", "WS/full");
		progress.report("waiting", "WS/full DEFLATE");
		progress.report("waiting output");
		progress.report("waiting", "stale");
		progress.observeOutput({ type: "text_start" });
		progress.observeOutput({ type: "thinking_delta", delta: "\n\n" });
		progress.observeOutput({ type: "text_delta", delta: "" });
		expect(labels.at(-1)).toBe("WS/full DEFLATE · waiting output");
		progress.observeOutput({ type: "text_end", content: "only final content" });
		progress.report("waiting output");
		progress.observeOutput({ type: "text_delta", delta: "more" });
		progress.report("request");
		progress.report("waiting", "SSE");
		progress.observeOutput({ type: "toolcall_start" });
		expect(labels).toEqual([
			"request", "WS/full · connecting", "WS/full DEFLATE · waiting", "WS/full DEFLATE · waiting output",
			"WS/full DEFLATE · response", "request", "SSE · waiting", "SSE · response",
		]);
	});

	it("handles output already present on a start event and late transport metadata", () => {
		const labels: string[] = [];
		const progress = createRequestProgress((phase, transport) => labels.push(formatRequestPhase(phase, transport)));
		progress.report("waiting output");
		progress.setTransport("SSE");
		progress.observeOutput({ type: "text_start", contentIndex: 0, partial: { content: [{ type: "text", text: "hello" }] } });
		progress.report("waiting");
		progress.report("request");
		progress.observeOutput({ type: "thinking_start", contentIndex: 0, partial: { content: [{ type: "thinking", thinking: "thought" }] } });
		expect(labels).toEqual(["waiting output", "SSE · waiting output", "SSE · response", "request", "response"]);
	});

	it("ignores late events, isolated observers cannot break requests", () => {
		const controller = new AbortController();
		const phases: string[] = [];
		const progress = createRequestProgress((phase) => {
			phases.push(phase);
			if (phase === "request") throw new Error("bad observer");
			return Promise.reject(new Error("rejected observer"));
		}, controller.signal);
		progress.report("request");
		progress.observeOutput({ type: "thinking_end", content: "reasoning" });
		controller.abort();
		progress.report("request");
		expect(phases).toEqual(["request", "response"]);
	});

	it("reports the wire encoding on dispatch, not on response; never repeats a failed observation", async () => {
		const seen: (string | undefined)[] = [];
		const response = Promise.withResolvers<Response>();
		let calls = 0;
		const fetch = observeRequestDispatch(() => { calls++; return response.promise; }, (encoding) => {
			seen.push(encoding);
			throw new Error("broken observer");
		});
		const request = new Request("https://example.test", { method: "POST", headers: { "content-encoding": "gzip" } });
		const sent = fetch(request);
		expect(seen).toEqual(["gzip"]);
		response.resolve(new Response("ok"));
		expect(await (await sent).text()).toBe("ok");
		expect(calls).toBe(1);
	});
});
