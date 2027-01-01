import { tmpdir } from "node:os";
/**
 * Manifest-selected stock Pi conformance for the read-only evidence profile and
 * immediate cancellation, through the prepared private runtime and the moved
 * core. A stateful synthetic provider scripts each child request; only the
 * private fork's own tools execute.
 */
import assert from "node:assert/strict";
import fs, { mkdirSync, unlinkSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { access, chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import test, { type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { queryObjects } from "node:v8";

import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";
import { ExtensionRunner, ModelRuntime, SessionManager } from "@earendil-works/pi-coding-agent";

import {
	captureAnchor,
	createPrivateRuntime,
	type ExecutionProfile,
	type PrivateInquiryInput,	type PrivateRuntime,
	runPrivateInquiry,
} from "../src/private-inquiry.js";

import { buildInquiryCorrection, type InquiryProgress, type InquiryRejection } from "../src/private-inquiry-feedback.js";

// POSIX: /var/tmp (not a RAM-backed /tmp); elsewhere the OS temp dir.
const TEST_TMP = process.platform === "win32" ? tmpdir() : "/var/tmp";

type Call = { readonly name: string; readonly arguments: Record<string, string | number> };
/** One scripted child response: tool calls, plain text, or a slow stream. */
type Step =
	| { readonly calls: readonly Call[] }
	| { readonly text: string }
	| { readonly hang: true };

interface Harness {
	readonly cwd: string;
	readonly runtime: PrivateRuntime;
	readonly models: ModelRuntime;
	readonly parent: SessionManager;
	readonly requests: Array<{ readonly toolResults: string[]; readonly serialized: string }>;
	readonly streamAborted: () => boolean;
}

const usage = { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };

async function harness(t: TestContext, script: (request: number, resultFile: string) => Step): Promise<Harness> {
	const cwd = await mkdtemp(join(TEST_TMP, "piu-evidence-"));
	t.after(() => rm(cwd, { recursive: true, force: true }));
	await writeFile(join(cwd, "notes.txt"), "the secret evidence token is AMBER-42\n");
	const models = await ModelRuntime.create({ modelsPath: null });
	const requests: Array<{ toolResults: string[]; serialized: string }> = [];
	let aborted = false;
	let resultFile = "";
	let callSeq = 0;
	models.registerProvider("piu-test", {
		baseUrl: "http://127.0.0.1:1",
		apiKey: "k",
		api: "openai-completions",
		streamSimple: (model, context, options) => {
			const messages = context.messages as Array<{ role: string; content?: unknown }>;
			const serialized = JSON.stringify(messages);
			// The marker holds a JSON string inside serialized JSON; Windows paths contain backslashes.
			const marker = serialized.match(/<private_inquiry_result_file>(.*?)<\/private_inquiry_result_file>/)?.[1];
			resultFile = marker === undefined ? resultFile : JSON.parse(JSON.parse(`"${marker}"`));
			const toolResults = messages
				.filter((message) => message.role === "toolResult")
				.map((message) => JSON.stringify(message.content));
			requests.push({ toolResults, serialized });
			const step = script(requests.length, resultFile);
			const base = { role: "assistant" as const, provider: model.provider, api: model.api, model: model.id, timestamp: Date.now(), usage };
			const stream = createAssistantMessageEventStream();
			if ("hang" in step) {
				// Slow provider: streams nothing until aborted.
				const partial = { ...base, content: [], stopReason: "stop" as const };
				queueMicrotask(() => stream.push({ type: "start", partial }));
				options?.signal?.addEventListener("abort", () => {
					aborted = true;
					const message = { ...base, content: [], stopReason: "aborted" as const, errorMessage: "aborted" };
					stream.push({ type: "error", reason: "aborted", error: message });
				}, { once: true });
				return stream;
			}
			const message = "calls" in step
				? { ...base, stopReason: "toolUse" as const, content: step.calls.map((call) => ({ type: "toolCall" as const, id: `c${++callSeq}`, name: call.name, arguments: call.arguments })) }
				: { ...base, stopReason: "stop" as const, content: [{ type: "text" as const, text: step.text }] };
			queueMicrotask(() => {
				stream.push({ type: "start", partial: { ...message, content: [] } });
				stream.push({ type: "done", reason: message.stopReason, message });
			});
			return stream;
		},
		models: [{ id: "local", name: "L", reasoning: false, input: ["text"], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 65536, maxTokens: 1024 }],
	});
	const parent = SessionManager.create(cwd, join(cwd, "sessions"));
	const ts = Date.now() - 1000;
	parent.appendMessage({ role: "system", content: "Parent instructions", timestamp: ts } as never);
	parent.appendMessage({ role: "user", content: "Parent task", timestamp: ts });
	const runtime = await createPrivateRuntime();
	t.after(() => runtime.dispose());
	return { cwd, runtime, models, parent, requests, streamAborted: () => aborted };
}

function inquire(
	h: Harness,
	profile: ExecutionProfile | undefined,
	signal?: AbortSignal,
	overrides: Partial<PrivateInquiryInput<string>> = {},
	privateRole?: string,
) {
	return runPrivateInquiry<string>({
		runtime: h.runtime,
		fork: {
			parent: h.parent,
			parentProviderRegistry: h.models,
			cwd: h.cwd,
			model: "piu-test/local",
			retryPolicy: "native",
			anchorId: captureAnchor(h.parent),
			...(privateRole ? { privateRole } : {}),
			...(profile === undefined ? {} : { profile }),
		},
		...(signal === undefined ? {} : { signal }),
		isCurrent: () => true,
		validate: (payload) =>
			typeof payload === "object" && payload !== null && typeof (payload as { answer?: unknown }).answer === "string"
				? { valid: true, value: (payload as { answer: string }).answer }
				: { valid: false, error: "answer required" },
		prompt: () => "Investigate, then write the result file.",
		correction: (error) => `Fix: ${error}`,
		...overrides,
	});
}

const writeCall = (file: string, answer: string): Call => ({ name: "write", arguments: { path: file, content: JSON.stringify({ answer }) } });
const write = (file: string, answer: string): Step => ({ calls: [writeCall(file, answer)] });
const EVIDENCE: ExecutionProfile = { kind: "read-only-evidence" };
const ONE_HELPER: ExecutionProfile = { kind: "read-only-evidence", maxHelperCalls: 1 };
const readEvidence: Step = { calls: [{ name: "read", arguments: { path: "notes.txt" } }] };

test("snapshot reads never open the matching disk file, including with whole retries enabled", async (t) => {
	const h = await harness(t, (n, file) => n === 1 ? readEvidence : write(file, "done"));
	const profile = { ...EVIDENCE, evidenceText: new Map([["notes.txt", "approved excerpt"]]) };
	const result = await inquire(h, profile, undefined, { wholeAttemptLimit: 2 });
	assert.equal(result.kind, "decision");
	assert.match(h.requests[1]!.serialized, /approved excerpt/);
	assert.doesNotMatch(h.requests[1]!.serialized, /AMBER-42/);
});

test("snapshot budget spans semantic rounds without extra invalid-result attempts", async (t) => {
	const h = await harness(t, (n, file) => {
		if (n === 6) return write(file, "first");
		if (n <= 11) return readEvidence;
		return { text: "no submission" };
	});
	const result = await inquire(h, { ...EVIDENCE, evidenceText: new Map([["notes.txt", "safe"]]) }, undefined, {
		reviewRounds: { limit: 3, assess: async () => ({ kind: "reject", feedback: "Check again." }) },
	});
	assert.equal(result.kind, "decision-failed");
	assert.equal(h.requests.length, 14);
	assert.match(h.requests[11]!.serialized, /evidence allowance is exhausted/i);
	assert.doesNotMatch(h.requests[13]!.serialized, /AMBER-42/);
});

test("snapshot mode rejects an entire mixed-path batch and search before effects", async (t) => {
	const h = await harness(t, (n, file) => {
		if (n === 1) return { calls: [
			{ name: "read", arguments: { path: "notes.txt" } },
			{ name: "read", arguments: { path: "../private" } },
		] };
		if (n === 2) return { calls: [{ name: "grep", arguments: { path: ".", pattern: "secret" } }] };
		return write(file, "done");
	});
	const result = await inquire(h, { ...EVIDENCE, evidenceText: new Map([["notes.txt", "approved excerpt"]]) });
	assert.equal(result.kind, "decision");
	assert.equal(h.requests.length, 3);
	assert.deepEqual(h.requests[2]!.toolResults, []);
	assert.doesNotMatch(h.requests[2]!.serialized, /approved excerpt|AMBER-42/);
});

test("finalization exhaustion returns one invalid attempt, then the normal replacement can submit", async (t) => {
	const h = await harness(t, (n, file) => n === 1 ? readEvidence : n <= 6 ? { text: "no result" } : write(file, "replacement"));
	const observed: number[] = [];
	const result = await inquire(h, ONE_HELPER, undefined, {
		invalidAttemptLimit: 1,
		wholeAttemptLimit: 2,
		onProgress: ({ wholeAttempt }) => { if (observed.at(-1) !== wholeAttempt) observed.push(wholeAttempt); },
	});
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(result.decision, "replacement");
	assert.deepEqual(observed, [1, 2]);
	assert.equal(h.requests.length, 7);
	for (const request of h.requests.slice(1, 6)) assert.match(request.serialized, /evidence allowance is exhausted/);
	assert.doesNotMatch(h.requests[6]!.serialized, /evidence allowance is exhausted/);
});

test("losing ownership at the last helper or during submit prevents handoff", async (t) => {
	for (const staleOn of [1, 2]) {
		let current = true;
		const h = await harness(t, (n, file) => n === 1 ? readEvidence : write(file, "late"));
		let prompts = 0;
		const runtime: PrivateRuntime = { ...h.runtime, async fork(input) {
			const child = await h.runtime.fork(input);
			const prompt = child.prompt.bind(child);
			child.prompt = async (text) => {
				await prompt(text);
				if (++prompts === staleOn) current = false;
			};
			return child;
		} };
		const result = await inquire(h, ONE_HELPER, undefined, { runtime, isCurrent: () => current, wholeAttemptLimit: 2 });
		assert.equal(result.kind, "cancelled");
		assert.equal(h.requests.length, staleOn);
	}
});

test("provider and result writes fail as execution errors, without another window request", async (t) => {
	for (const failure of ["provider", "write"]) {
		const h = await harness(t, (n, file) => {
			if (n === 1) return readEvidence;
			if (failure === "provider") throw new Error("provider unavailable");
			unlinkSync(file);
			mkdirSync(file);
			return write(file, "cannot write to a directory");
		});
		const result = await inquire(h, ONE_HELPER);
		assert.equal(result.kind, "execution-error", JSON.stringify(result));
		assert.equal(h.requests.length, 2);
	}
});

test("replacement inherits remaining helper budget and can write at zero", { timeout: 60_000 }, async (t) => {
	const read: Call = { name: "read", arguments: { path: "notes.txt" } };
	const grep: Call = { name: "grep", arguments: { pattern: "AMBER", path: "." } };
	const h = await harness(t, (n, file) => {
		if (n === 1) return { calls: [read, grep, { name: "ls", arguments: { path: "." } }] };
		if (n <= 4) return { text: "no result" };
		if (n === 5) return { calls: [read] };
		if (n === 6) return { calls: [grep] };
		return write(file, "recovered");
	});
	const result = await inquire(h, { kind: "read-only-evidence", maxHelperCalls: 4 }, undefined, { wholeAttemptLimit: 3 });
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(result.decision, "recovered");
	assert.equal(h.requests.length, 7);
	assert.match(h.requests[5]!.toolResults.join("\n"), /AMBER-42/);
	assert.equal(h.requests[6]!.toolResults.length, 1, "exhausted helper did not execute");
	assert.match(h.requests[6]!.serialized, /budget \(1\) is exhausted/);
});

test("last failure reports only its own verified evidence or no session", { timeout: 60_000 }, async (t) => {
	const h = await harness(t, (_n, file) => write(file, "rejected by validator"));
	for (const forkLast of [true, false]) {
		let firstSessionFile: string | undefined;
		const result = await inquire(h, EVIDENCE, undefined, {
			wholeAttemptLimit: 2,
			async runtime(attempt) {
				if (attempt === 2 && !forkLast) throw new Error("final setup failed");
				return { ...h.runtime, async fork(input) {
					const child = await h.runtime.fork(input);
					if (attempt === 1) firstSessionFile = child.sessionFile;
					return child;
				} };
			},
			validate: () => { throw new Error("validator failed"); },
		});
		assert.equal(result.kind, "execution-error");
		assert.ok(firstSessionFile);
		await access(firstSessionFile);
		if (forkLast) {
			assert.equal(result.error, "validator failed");
			assert.equal(result.session?.kind, "available");
			assert.notEqual(result.session.path, firstSessionFile);
			await access(result.session.path);
		} else {
			assert.equal(result.error, "final setup failed");
			assert.deepEqual(result.session, { kind: "unavailable", reason: "no-session" });
		}
	}
});

test("evidence helpers execute in the child and do not consume terminal attempts", { timeout: 60_000 }, async (t) => {
	const h = await harness(t, (n, file) =>
		n === 1 ? { calls: [{ name: "read", arguments: { path: "notes.txt" } }, { name: "ls", arguments: { path: "." } }] }
			: n === 2 ? { calls: [{ name: "grep", arguments: { pattern: "AMBER", path: "." } }, { name: "find", arguments: { pattern: "*.txt", path: "." } }] }
				: n === 3 ? write(file, "AMBER-42")
					: { text: "unexpected" });
	const result = await inquire(h, EVIDENCE);
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(result.kind === "decision" && result.decision, "AMBER-42");
	assert.equal(h.requests.length, 3, "two helper turns + one write; no post-write request");
	// The read and grep actually ran inside the private child.
	assert.match(h.requests[1]!.toolResults.join("\n"), /AMBER-42/);
	assert.match(h.requests[2]!.toolResults.join("\n"), /notes\.txt/);
});

test("a native fork starts without reading the entire JSONL as one string", { timeout: 120_000 }, async (t) => {
	const h = await harness(t, (_, file) => write(file, "ready"));
	const large = process.env.PIU_TEST_LARGE_FORK === "1";
	if (large) {
		const payload = "x".repeat(512 * 1024);
		for (let i = 0; i < 1164; i++) h.parent.appendCustomEntry("bulk", payload);
	}
	h.parent.appendMessage({
		role: "assistant", provider: "piu-test", api: "openai-completions", model: "local",
		stopReason: "stop", timestamp: Date.now(), usage,
		content: [{ type: "redacted_thinking", data: "discard-me" }, { type: "text", text: "preserve-me" }],
	} as never);
	const anchorId = captureAnchor(h.parent);
	h.parent.appendMessage({ role: "user", content: "after-anchor", timestamp: Date.now() });
	const read = fs.readFileSync;
	const guard = t.mock.method(fs, "readFileSync", (path: string, options: BufferEncoding) => {
		if (typeof path === "string" && /[\\/]forks[\\/].*\.jsonl$/.test(path)) {
			throw Object.assign(new RangeError("whole-file read"), { code: "ERR_STRING_TOO_LONG" });
		}
		return read(path, options);
	});
	syncBuiltinESMExports();
	t.after(() => { guard.mock.restore(); syncBuiltinESMExports(); });
	const result = await inquire(h, EVIDENCE, undefined, {
		fork: { parent: h.parent, parentProviderRegistry: h.models, cwd: h.cwd, model: "piu-test/local", retryPolicy: "native", anchorId },
	});
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(result.session?.kind, "available");
	const tail = async (file: string) => {
		const size = (await stat(file)).size;
		if (large) assert.ok(size > 610_000_000);
		let text = "";
		for await (const chunk of fs.createReadStream(file, { start: Math.max(0, size - 65536), encoding: "utf8" })) text += chunk;
		return text;
	};
	const fork = await tail(result.session.path);
	assert.match(fork, /preserve-me/);
	assert.doesNotMatch(fork, /discard-me|after-anchor/);
	assert.match(await tail(h.parent.getSessionFile()!), /discard-me/);
});

test("native write size failure stops after one fork and reports its actual file", async (t) => {
	const h = await harness(t, () => ({ text: "unused" }));
	const branch = SessionManager.prototype.createBranchedSession;
	const files: string[] = [];
	t.mock.method(SessionManager.prototype, "createBranchedSession", function (this: SessionManager, id: string) {
		files.push(branch.call(this, id)!);
		throw new RangeError("Invalid string length");
	});
	const result = await inquire(h, EVIDENCE, undefined, { wholeAttemptLimit: 3 });
	assert.equal(files.length, 1);
	assert.notEqual(files[0], h.parent.getSessionFile());
	assert.equal(result.kind, "execution-error");
	assert.equal(result.forkSizeLimit, true);
	assert.deepEqual(result.session, { kind: "available", path: files[0] });
});

test("a failed inquiry retains the real fork JSONL at its advertised path", { timeout: 60_000 }, async (t) => {
	// Three provider replies never write the result file: the correction
	// allowance is exhausted and the logical inquiry ends decision-failed.
	const h = await harness(t, () => ({ text: "I refuse to write." }));
	const result = await inquire(h, EVIDENCE);
	assert.equal(result.kind, "decision-failed", JSON.stringify(result));
	assert.equal(h.requests.length, 3, "three consumed responses, none extra");
	const session = result.session;
	assert.equal(session?.kind, "available", JSON.stringify(result.session));
	if (session?.kind !== "available") return;
	assert.equal(isAbsolute(session.path), true, "full copyable absolute path");
	assert.match(session.path, /[\\/]forks[\\/]/, "real native fork location, not the temp result dir");
	// Settlement and disposal already happened: the file is still there,
	// regular, readable, and holds the failed child's own persisted history.
	assert.equal((await stat(session.path)).isFile(), true);
	await access(session.path);
	const persisted = await readFile(session.path, "utf8");
	assert.match(persisted, /I refuse to write\./, "own replies persisted");
	assert.match(persisted, /private_inquiry_result_file/, "inquiry prompt persisted");
});

test("setup failure after fork creation preserves the real session locator", { timeout: 60_000 }, async (t) => {
	// A parent with no inheritable system state fails inside fork() AFTER the
	// native fork JSONL already exists: the typed error must carry that file.
	const { WatchdogForkSetupError } = await import("private-inquiry-subagents-runtime/watchdog-runtime");
	const h = await harness(t, () => ({ text: "unused" }));
	const bareParent = SessionManager.create(h.cwd, join(h.cwd, "sessions2"));
	bareParent.appendMessage({ role: "user", content: "no system state", timestamp: Date.now() } as never);
	try {
		await h.runtime.fork({
			parent: bareParent,
			parentProviderRegistry: h.models,
			cwd: h.cwd,
			agentDir: await mkdtemp(join(TEST_TMP, "piu-evidence-agent-")),
			resultFile: join(await mkdtemp(join(TEST_TMP, "piu-evidence-result-")), "result.json"),
			model: "piu-test/local",
			retryPolicy: "native",
			anchorId: captureAnchor(bareParent),
		});
		assert.fail("fork should fail without inheritable system state");
	} catch (error) {
		assert.ok(error instanceof WatchdogForkSetupError, `expected typed setup error, got ${error}`);
		const file = (error as InstanceType<typeof WatchdogForkSetupError>).sessionFile;
		assert.equal(isAbsolute(file), true);
		assert.match(file, /[\\/]forks[\\/]/);
		assert.equal((await stat(file)).isFile(), true, "the retained fork JSONL exists");
		assert.match(await readFile(file, "utf8"), /no system state/, "fork persisted parent history");
		// And the shared core surfaces that same locator as available evidence.
		const result = await runPrivateInquiry<string>({
			runtime: {
				fork: () => Promise.reject(error),
				dispose: () => {},
			},
			fork: {
				parent: h.parent,
				parentProviderRegistry: h.models,
				cwd: h.cwd,
				model: "piu-test/local",
				retryPolicy: "native",
			},
			isCurrent: () => true,
			validate: () => ({ valid: false, error: "unused" }),
			prompt: () => "unused",
			correction: () => "unused",
		});
		assert.equal(result.kind, "execution-error");
		assert.deepEqual(result.session, { kind: "available", path: file });
	}
});

test("opt-in private role follows the parent prefix exactly once and never persists to parent", async (t) => {
	const marker = "Host-only review role";
	const h = await harness(t, (n, file) => n === 2 ? { text: "invalid" } : write(file, "ok"));
	const before = h.parent.getBranch();
	assert.equal((await inquire(h, undefined)).kind, "decision");
	assert.equal((await inquire(h, undefined, undefined, {}, marker)).kind, "decision");
	assert.equal(h.requests.length, 3);
	const baseline = h.requests[0]!.serialized;
	assert.ok(!baseline.includes(marker));
	const prefix = baseline.slice(0, baseline.indexOf("Parent task") + "Parent task".length);
	for (const { serialized } of h.requests.slice(1)) {
		assert.ok(serialized.startsWith(prefix));
		assert.equal(serialized.split(marker).length, 2);
		assert.ok(serialized.indexOf(marker) < serialized.indexOf("Investigate, then write"));
	}
	assert.deepEqual(h.parent.getBranch(), before);
});

test("context_with_system hook applies the fork projection without extension errors", { timeout: 60_000 }, async (t) => {
	// The SDK swallows hook errors and continues with untransformed messages;
	// capture ExtensionRunner.emitError so a swallowed context_with_system
	// fault cannot produce a false green.
	const emitted: Array<{ event?: unknown; error?: unknown }> = [];
	const originalEmit = ExtensionRunner.prototype.emitError;
	ExtensionRunner.prototype.emitError = function (error) {
		emitted.push(error as { event?: unknown; error?: unknown });
		return originalEmit.call(this, error);
	};
	t.after(() => {
		ExtensionRunner.prototype.emitError = originalEmit;
	});
	const h = await harness(t, (n, file) => (n === 1 ? write(file, "projected") : { text: "unexpected" }));
	let result;
	try {
		result = await inquire(h, EVIDENCE);
	} finally {
		ExtensionRunner.prototype.emitError = originalEmit;
	}
	assert.equal(result!.kind, "decision", JSON.stringify(result));
	assert.equal(result!.kind === "decision" && result!.decision, "projected");
	assert.equal(h.requests.length, 1);
	const hookErrors = emitted.filter(
		(e) => e.event === "context_with_system" || String(e.error ?? "").includes("forkedAt"),
	);
	assert.deepEqual(hookErrors, [], `swallowed context hook errors: ${JSON.stringify(emitted)}`);
	// The fork projection actually ran: inherited parent system state is in
	// the outgoing request, while the child's own generated preamble/rules
	// are not leaked into the provider request.
	const sent = h.requests[0]!.serialized;
	assert.match(sent, /Parent instructions/, "inherited parent system state projected");
	assert.match(sent, /Parent task/, "inherited conversation projected");
	// projectForkRequest ran: the request carries the parent's system prefix
	// plus the folded subagent_instructions block, not the child's own
	// generated preamble/rules/docs sections as top-level system entries.
	assert.match(sent, /subagent_instructions/, "fork projection applied");
	assert.doesNotMatch(sent, /"preamble":/, "no child-generated system prompt sections");
});

test("overlapping inquiries load each child once and release both histories after disposal", async (t) => {
	const h = await harness(t, () => ({ text: "unused" }));
	const opened: WeakRef<SessionManager>[] = [];
	const originalOpen = SessionManager.open;
	SessionManager.open = (...args) => {
		const manager = originalOpen(...args);
		opened.push(new WeakRef(manager));
		return manager;
	};
	async function overlap() {
		const children = await Promise.all([1, 2].map((n) => h.runtime.fork({
			parent: h.parent, parentProviderRegistry: h.models, cwd: h.cwd, agentDir: join(h.cwd, "agent"),
			resultFile: join(h.cwd, `result-${n}.json`), model: "piu-test/local", retryPolicy: "native",
		})));
		try {
			assert.notEqual(children[0]!.sessionId, children[1]!.sessionId);
		} finally {
			await Promise.all(children.map((child) => child.dispose()));
		}
	}
	try {
		await overlap();
	} finally {
		SessionManager.open = originalOpen;
	}
	// WeakRefs survive their creation turn. queryObjects forces a full GC without --expose-gc.
	await setImmediate();
	queryObjects(SessionManager, { format: "count" });
	assert.equal(opened.filter((ref) => ref.deref()).length, 0, "a disposed child still owns its transcript");
	assert.equal(opened.length, 2, "each private branch should be read only once");
});

test("two private decisions preserve the parent and isolate child writes under heap pressure", { timeout: 120_000 }, async (t) => {
	const h = await harness(t, (n, file) => write(file, `private-answer-${n}`));
	// Seeded, independent blocks avoid string sharing and make CI failures reproducible.
	let seed = 0x197409;
	// Mix sizes in equal-volume pairs. Also exercise fixed-size rows on the shipping Node.
	const fixed = process.env.PIU_FIXED_ROWS === "1";
	const block = Buffer.alloc(96 * 1024);
	for (let i = 0; i < 1024; i++) {
		const length = (fixed ? 64 : [32, 96, 48, 80][i % 4]!) * 1024;
		for (let j = 0; j < length; j += 4) {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			block.writeUInt32LE(seed, j);
		}
		h.parent.appendCustomEntry("bulk", block.toString("base64", 0, length));
	}
	const file = h.parent.getSessionFile()!;
	const before = (await stat(file)).size;
	assert.ok(before > 80 * 1024 * 1024);
	const decisions = await Promise.all([inquire(h, undefined), inquire(h, undefined)]);
	const paths = new Set([file]);
	const answers = new Set(["private-answer-1", "private-answer-2"]);
	for (const result of decisions) {
		assert.equal(result.kind, "decision");
		assert.ok(answers.delete(result.decision));
		assert.equal(result.session?.kind, "available");
		const path = result.session.path;
		paths.add(path);
		const size = (await stat(path)).size;
		assert.ok(size > before);
		let tail = "";
		for await (const part of fs.createReadStream(path, { start: size - 65536, encoding: "utf8" })) tail += part;
		assert.deepEqual([...new Set(tail.match(/private-answer-\d+/g))], [result.decision]);
	}
	assert.equal(paths.size, 3);
	assert.equal((await stat(file)).size, before);
});

test("cancellation after native branch creation retains the fork as evidence", async (t) => {
	const h = await harness(t, () => ({ text: "unused" }));
	const controller = new AbortController();
	const create = SessionManager.prototype.createBranchedSession;
	let file: string | undefined;
	t.mock.method(SessionManager.prototype, "createBranchedSession", function (this: SessionManager, id: string) {
		file = create.call(this, id);
		controller.abort(Object.create(null));
		return file;
	});
	const result = await inquire(h, undefined, controller.signal);
	assert.equal(result.kind, "cancelled");
	assert.ok(file);
	assert.deepEqual(result.session, { kind: "available", path: file });
	assert.equal(h.requests.length, 0);
});

test("independent plugins queue only fork preparation and cancel without opening a session", { timeout: 30_000 }, async (t) => {
	const h = await harness(t, () => ({ text: "unused" }));
	const url = import.meta.resolve("private-inquiry-subagents-runtime/watchdog-runtime");
	const copy = await import(`${url}?second-plugin`);
	const second: PrivateRuntime = copy.createWatchdogRuntime();
	t.after(() => second.dispose());
	// Force native fork cleanup and hold its atomic rename while the other plugin starts.
	h.parent.appendMessage({
		role: "assistant", provider: "piu-test", api: "openai-completions", model: "local", usage,
		stopReason: "toolUse", timestamp: Date.now(), content: [{ type: "toolCall", id: "pending", name: "x", arguments: {} }],
	});
	const entered = Promise.withResolvers<void>();
	const resume = Promise.withResolvers<void>();
	const rename = fs.promises.rename;
	let held = false;
	const gate = t.mock.method(fs.promises, "rename", async (from: string, to: string) => {
		if (!held && to.includes("forks")) {
			held = true;
			entered.resolve();
			await resume.promise;
			throw new Error("simulated rename failure");
		}
		return rename(from, to);
	});
	syncBuiltinESMExports();
	t.after(() => { gate.mock.restore(); syncBuiltinESMExports(); });
	const opens = t.mock.method(SessionManager, "open");
	const input = { parent: h.parent, parentProviderRegistry: h.models, cwd: h.cwd, agentDir: join(h.cwd, "agent"),
		resultFile: join(h.cwd, "result.json"), model: "piu-test/local", retryPolicy: "native" as const };
	const first = assert.rejects(h.runtime.fork(input), /simulated rename failure/);
	await entered.promise;
	const cancel = new AbortController();
	const queued = Promise.withResolvers<AbortSignal | undefined>();
	const waiting = inquire(h, undefined, cancel.signal, { runtime: {
		...second,
		fork(input) {
			queued.resolve(input.signal);
			return second.fork(input);
		},
	} });
	const forwarded = await queued.promise;
	const next = second.fork(input);
	try {
		await setImmediate();
		cancel.abort({ get name() { throw new Error("unreadable cancellation reason"); } });
		assert.ok(forwarded?.aborted);
		assert.equal((await waiting).kind, "cancelled");
		assert.equal(opens.mock.callCount(), 1);
	} finally {
		resume.resolve();
		await first;
		await (await next).dispose();
	}
});

test("a post-create resolver failure keeps the real restored fork locator", { timeout: 60_000 }, async (t) => {
	// Fault window: native createBranchedSession() returned, then the
	// resolver's post-create inspection throws before prepare completes.
	// Simulated through SessionManager.open: after the real fork is created
	// the file is moved aside (existsSync fails → fallback path), and the
	// first fallback getHeader() restores it and throws the injected EIO.
	const fs = await import("node:fs");
	const originalOpen = SessionManager.open;
	let injected = 0;
	SessionManager.open = function (this: unknown, ...args: unknown[]) {
		const manager = Reflect.apply(originalOpen, this, args) as SessionManager;
		const create = manager.createBranchedSession.bind(manager);
		const realGetHeader = manager.getHeader?.bind(manager);
		let state: { file: string; backup: string } | undefined;
		return Object.assign(manager, {
			createBranchedSession: (leafId: string) => {
				const file = create(leafId);
				if (file !== undefined && injected === 0) {
					injected++;
					const backup = `${file}.eio-backup`;
					fs.renameSync(file, backup);
					state = { file, backup };
				}
				return file;
			},
			getHeader: () => {
				if (state !== undefined) {
					// Restore the real fork content, then fail the inspection.
					fs.renameSync(state.backup, state.file);
					state = undefined;
					const error = new Error("INJECTED_FORK_READ_EIO") as NodeJS.ErrnoException;
					error.code = "EIO";
					throw error;
				}
				return realGetHeader?.();
			},
		});
	} as typeof SessionManager.open;
	t.after(() => {
		SessionManager.open = originalOpen;
	});
	const h = await harness(t, () => ({ text: "unused" }));
	let result;
	try {
		result = await inquire(h, EVIDENCE);
	} finally {
		SessionManager.open = originalOpen;
	}
	assert.equal(injected, 1, "the injected post-create fault actually fired");
	assert.equal(result!.kind, "execution-error", JSON.stringify(result));
	assert.match(
		result!.kind === "execution-error" ? result!.error : "",
		/INJECTED_FORK_READ_EIO/,
		"original setup failure preserved",
	);
	assert.equal(h.requests.length, 0, "zero provider requests or extra forks");
	// The known locator — captured at createBranchedSession — survives the
	// prepare-stage failure; after the transient fault the real readable fork
	// is advertised, not "no-session" and not the parent.
	assert.equal(result!.session?.kind, "available", JSON.stringify(result!.session));
	if (result!.session?.kind === "available") {
		assert.match(result!.session.path, /[\\/]forks[\\/]/);
		assert.equal((await stat(result!.session.path)).isFile(), true);
		assert.match(await readFile(result!.session.path, "utf8"), /Parent task/);
		assert.doesNotMatch(result!.session.path, /parent\.jsonl/);
	}
});

test("a successful inquiry advertises its available session too", { timeout: 60_000 }, async (t) => {
	const h = await harness(t, (n, file) => (n === 1 ? write(file, "kept") : { text: "unexpected" }));
	const result = await inquire(h, EVIDENCE);
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(result.session?.kind, "available");
	if (result.session?.kind === "available") {
		await access(result.session.path);
	}
});

test("write-only profile rejects helpers before any effect", { timeout: 60_000 }, async (t) => {
	const h = await harness(t, (n, file) =>
		n === 1 ? { calls: [{ name: "read", arguments: { path: "notes.txt" } }] } : write(file, "ok"));
	const result = await inquire(h, undefined);
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(h.requests.length, 2, "rejected helper = one consumed attempt, then corrected");
	assert.doesNotMatch(h.requests[1]!.toolResults.join("\n"), /AMBER-42/, "the read never executed");
});

test("mixed helper+write and unknown-tool batches execute nothing", { timeout: 60_000 }, async (t) => {
	const h = await harness(t, (n, file) =>
		n === 1 ? { calls: [{ name: "read", arguments: { path: "notes.txt" } }, writeCall(file, "too-early")] }
			: n === 2 ? { calls: [{ name: "bash", arguments: { command: "echo pwned > pwned.txt" } }] }
				: write(file, "final"));
	const result = await inquire(h, EVIDENCE);
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(result.kind === "decision" && result.decision, "final", "the mixed batch's write never landed");
	assert.equal(h.requests.length, 3);
	for (const request of h.requests) assert.doesNotMatch(request.toolResults.join("\n"), /AMBER-42/);
});

test("one operation-wide helper budget: an over-budget batch is rejected whole", { timeout: 60_000 }, async (t) => {
	const read = (i: number): Call => ({ name: "read", arguments: { path: "notes.txt", offset: i } });
	const h = await harness(t, (n, file) =>
		n === 1 ? { calls: [read(1), read(2), read(3), read(4), read(5), read(6), read(7), read(8)] }
			: n === 2 ? { calls: [read(9), read(10), read(11)] } // 8 + 3 > 10
				: write(file, "bounded"));
	const result = await inquire(h, EVIDENCE);
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(h.requests.length, 3);
	assert.equal(h.requests[2]!.toolResults.length, 8, "only the first eight admitted reads produced results");
});

test("duplicate evidence calls in one response are rejected", { timeout: 60_000 }, async (t) => {
	const dup: Call = { name: "read", arguments: { path: "notes.txt" } };
	const h = await harness(t, (n, file) => (n === 1 ? { calls: [dup, dup] } : write(file, "deduped")));
	const result = await inquire(h, EVIDENCE);
	assert.equal(result.kind, "decision", JSON.stringify(result));
	assert.equal(h.requests[1]!.toolResults.length, 0, "nothing executed");
});

test("file observations distinguish corrections from actual replacement children", { timeout: 60_000 }, async (t) => {
	const phases: InquiryProgress[] = [];
	const h = await harness(t, (n, file) => n < 4 ? { text: "not a result" } : write(file, "accepted"));
	const result = await inquire(h, EVIDENCE, undefined, {
		wholeAttemptLimit: 3,
		onProgress(progress) {
			phases.push(progress);
			throw new Error("rendering is optional");
		},
	});
	assert.equal(result.kind, "decision");
	assert.equal(h.requests.length, 4);
	assert.deepEqual(phases.filter((p) => p.phase === "waiting for model" || p.phase === "correcting")
		.map((p) => [p.wholeAttempt, p.answer]), [[1, 1], [1, 2], [1, 3], [2, 1]]);
	assert.equal(new Set(phases.map((p) => p.startedAt)).size, 1);
	assert.equal(new Set(phases.map((p) => p.operation)).size, 1);
});

test("classified corrections distinguish submission failures before effects", { timeout: 60_000 }, async (t) => {
	const wrong = "never-echo-this-path.txt";
	const helper: Call = { name: "read", arguments: { path: "notes.txt" } };
	const cases: Array<[InquiryRejection["kind"], (file: string) => Step]> = [
		["missing-submission", () => ({ text: "not a result" })],
		["mixed-submission", (file) => ({ calls: [helper, writeCall(file, "private")] })],
		["multiple-submissions", (file) => ({ calls: [writeCall(file, "first"), writeCall(file, "second")] })],
		["wrong-destination", () => write(wrong, "private")],
		["invalid-arguments", (file) => ({ calls: [{ name: "write", arguments: { path: file, content: 42 } }] })],
		["forbidden-tool", () => ({ calls: [{ name: "edit", arguments: { path: wrong } }] })],
		["duplicate-evidence", () => ({ calls: [helper, helper] })],
		["evidence-budget", () => ({ calls: [helper, { name: "ls", arguments: { path: "." } }] })],
		["schema", (file) => ({ calls: [{ name: "write", arguments: { path: file, content: '{"answer":42}' } }] })],
	];
	const prompts = new Set<string>();
	for (const [kind, first] of cases) {
		const h = await harness(t, (n, file) => n === 1 ? first(file) : write(file, "accepted"));
		const result = await inquire(h, { kind: "read-only-evidence", maxHelperCalls: 1 }, undefined, {
			correction: (_legacy, _file, rejection) => {
				assert.equal(rejection?.kind, kind);
				const prompt = buildInquiryCorrection(rejection, { kind: "file" });
				assert.doesNotMatch(prompt, /never-echo-this-path|AMBER-42/);
				prompts.add(prompt);
				return prompt;
			},
		});
		assert.equal(result.kind, "decision", JSON.stringify(result));
		assert.equal(h.requests.length, 2);
		assert.equal(h.requests[1]!.toolResults.length, kind === "schema" ? 1 : 0);
		await assert.rejects(access(join(h.cwd, wrong)));
	}
	assert.equal(prompts.size, cases.length);
});

test("the child's result write never follows a link that replaced the result file", { timeout: 60_000 }, async (t) => {
	const fs = await import("node:fs");
	let target = "";
	const h = await harness(t, (n, file) => {
		if (n === 1) {
			// Outside the owned temp dir, which cleanup removes.
			target = join(h.cwd, "outside.txt");
			fs.writeFileSync(target, "untouched");
			fs.rmSync(file);
			fs.symlinkSync(target, file);
		}
		return write(file, "redirected");
	});
	const result = await inquire(h, undefined);
	assert.equal(result.kind, "execution-error", JSON.stringify(result));
	assert.equal(fs.readFileSync(target, "utf8"), "untouched");
	assert.equal(h.requests.length, 1, "no retry after a host file failure");
});

test("abort during a provider stream settles cancelled promptly", { timeout: 60_000 }, async (t) => {
	const h = await harness(t, () => ({ hang: true }));
	const controller = new AbortController();
	const pending = inquire(h, EVIDENCE, controller.signal, { wholeAttemptLimit: 3 });
	while (h.requests.length === 0) await new Promise((resolve) => setTimeout(resolve, 10));
	const started = performance.now();
	controller.abort();
	const result = await pending;
	const elapsed = performance.now() - started;
	assert.equal(result.kind, "cancelled");
	assert.equal(h.streamAborted(), true, "the provider request itself was aborted");
	assert.ok(elapsed < 1000, `settled in ${elapsed.toFixed(0)}ms`);
	assert.equal(h.requests.length, 1, "no further provider call after abort");
});

// The shadow rg is a POSIX shell script, which Windows cannot execute.
test("abort during a slow grep subprocess kills it and settles promptly", { timeout: 60_000, skip: process.platform === "win32" }, async (t) => {
	// Shadow ripgrep with a slow script inside an isolated agent bin dir.
	const agentDir = await mkdtemp(join(TEST_TMP, "piu-evidence-agent-"));
	t.after(() => rm(agentDir, { recursive: true, force: true }));
	const marker = join(agentDir, "rg.pid");
	await mkdir(join(agentDir, "bin"), { recursive: true });
	await writeFile(join(agentDir, "bin", "rg"), `#!/bin/sh\necho $$ > ${marker}\nexec sleep 30\n`);
	await chmod(join(agentDir, "bin", "rg"), 0o755);
	const { execFile } = await import("node:child_process");
	const { promisify } = await import("node:util");
	// getBinDir() is read at SDK module load: run this scenario in a fresh process.
	const child = promisify(execFile)(process.execPath, ["--import", "tsx", "--test", "--test-reporter=tap", "--test-name-pattern=^grep-abort-scenario$", import.meta.filename], {
		// Drop the parent test runner's context so the child reports its own TAP.
		env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== "NODE_TEST_CONTEXT")), PI_CODING_AGENT_DIR: agentDir, PIU_GREP_ABORT_SCENARIO: marker },
		timeout: 50_000,
	});
	const { stdout } = await child;
	assert.match(stdout, /# pass 1/);
	assert.match(stdout, /# fail 0/);
});

if (process.env.PIU_GREP_ABORT_SCENARIO !== undefined) {
	test("grep-abort-scenario", { timeout: 40_000 }, async (t) => {
		const marker = process.env.PIU_GREP_ABORT_SCENARIO!;
		const { readFile } = await import("node:fs/promises");
		const h = await harness(t, () => ({ calls: [{ name: "grep", arguments: { pattern: "AMBER", path: "." } }] }));
		const controller = new AbortController();
		const pending = inquire(h, EVIDENCE, controller.signal);
		let pid = 0;
		for (let i = 0; i < 400 && pid === 0; i++) {
			pid = Number((await readFile(marker, "utf8").catch(() => "")).trim()) || 0;
			if (pid === 0) await new Promise((resolve) => setTimeout(resolve, 25));
		}
		assert.ok(pid > 0, "slow rg subprocess started");
		const started = performance.now();
		controller.abort();
		const result = await pending;
		const elapsed = performance.now() - started;
		assert.equal(result.kind, "cancelled");
		assert.ok(elapsed < 1000, `settled in ${elapsed.toFixed(0)}ms`);
		await new Promise((resolve) => setTimeout(resolve, 100));
		assert.throws(() => process.kill(pid, 0), "the rg subprocess is dead");
		assert.equal(h.requests.length, 1, "no further provider call after abort");
	});
}
