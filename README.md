# pi-extension-utils

Shared utilities for Pi extensions. The package exposes independent entry points and has no native bindings. Most entry points are dependency-free at runtime; `transport` uses `proxy-agent` and `undici`, while the optional `private-inquiry` runtime is installed and patched only when a consumer explicitly provides it (see below).

## Private thinking limits

`pi-extension-utils/thinking-cap` exports `capThinkingLevel(parent, cap)` and `skipsThinkingCap(model, exclusions)`. Keep the parent level when the cache guard returns true. Otherwise apply the ceiling (default `medium`, `inherit` disables it). Lower and unknown levels pass through. Exclusions match case-insensitive substrings of `provider/id`; an explicit list replaces the defaults. The policy does not mutate Pi or load a model registry.

## Semantic hooks

`pi-extension-utils/semantic-hook` validates and publishes neutral best-effort events on Pi's shared `pi:semantic-hook:v1` EventBus channel without importing Pi types or runtime code.

```ts
import {
  publishSemanticHook,
  subscribeSemanticHooks,
} from "pi-extension-utils/semantic-hook";

const unsubscribe = subscribeSemanticHooks(
  pi.events,
  (hook) => console.log(hook.name, hook.values),
  (reason) => console.warn(`ignored malformed semantic hook: ${reason}`),
);

publishSemanticHook(pi.events, {
  name: "build-finished",
  values: { RESULT: "SUCCESS" },
});
```

Envelopes use lowercase kebab-case names and optional uppercase-snake string values. Parser output is an immutable copy. Delivery is synchronous, current-listener-only, and has no acknowledgement, retry, replay, buffering, or consumer exception policy. Plugins retain ownership of hook meanings, configuration, and state machines.

## Process domain

`pi-extension-utils/process-domain` provides one root-owned local transport and inherited child nodes:

- framed messaging over loopback TCP (`node:net`) with directed sends, broadcast, receive acknowledgements, and peer events;
- application-level ping/pong heartbeat options for liveness, so a frozen peer is reported even though the kernel keeps its connection open;
- Pi lifecycle forwarding without imposing a watchdog state machine;
- one listener on an ephemeral loopback port (`tcp://127.0.0.1:*`); every peer is one exact connection, so a disconnect maps to one exact node;
- an inherited authenticated declaration in `PI_EXTENSION_UTILS_PROCESS_DOMAIN`.

The wire format is a 4-byte big-endian length prefix carrying a strictly validated JSON envelope (64 KiB bound, fail-closed). Authentication is a per-connection HMAC challenge-response: fresh nonces on every connection make consumed proofs useless for replay, and a reconnecting peer fences and replaces its stale incarnation. Disconnected clients retry connection every fixed 1 second, open a brand-new connection, and rerun the full handshake; pending sends fail instead of being replayed. Consumers receive the online peer event and must publish any newly queried business state themselves. A receipt acknowledgement resolves once the message reaches the target peer; routed messages acknowledge only after every downstream hop acknowledged.

```ts
import { attachPiLifecycle, openProcessDomain } from "pi-extension-utils/process-domain";

const node = await openProcessDomain({
  metadata: { extension: "pi-reflect-watchdog" },
});

attachPiLifecycle(node, pi, sessionId);
node.subscribe("work", (message) => console.log(message.senderId, message.value));
await node.broadcast("work", { kind: "turn-end" });
```

The root is the only node that binds endpoints. Children only connect to inherited endpoints. The transport does not own counters, retry policies, idle decisions, watchdog thresholds, or durable delivery.

Startup failures are exposed as `ProcessDomainOpenError` with a stable `code`: `INVALID_DECLARATION`, `AUTHENTICATION_FAILED`, or `CONNECTION_UNAVAILABLE`. Consumers should branch only through `isProcessDomainOpenError()` and `code`; the public error message is sanitized and is not a classification contract.

## Transport

`pi-extension-utils/transport` provides host-independent HTTP upload compression, environment/fixed proxy routing for fetch and WebSocket connectors, WebSocket permessage-deflate negotiation policy, and transport labels. It is independent of the root entry point, so importing it does not load Pi or private-inquiry code.

```ts
import {
  createEnvironmentProxyFetch,
  createRequestCompressionFetch,
  createWebSocketProxyAgent,
  getWebSocketCompressionPolicy,
  transportLabel,
} from "pi-extension-utils/transport";
```

`pi-extension-utils/transport/progress` is the browser-safe request-progress entry point. It does not import the Node proxy or compression dependencies:

```ts
import { createRequestProgress, observeRequestDispatch } from "pi-extension-utils/transport/progress";
```

`directionalTransportLabel` keeps compression evidence directional: `SSE ↑Zstd` is request-upload compression, `SSE ↓gzip` is a response `Content-Encoding`, and `WS/full ⇄DEFLATE` means the WebSocket handshake negotiated bidirectional `permessage-deflate`. The legacy `transportLabel` remains for compatibility. Upload compression uses Zstd level 3, gzip/DEFLATE level 3, and Brotli quality 1; WebSocket compression uses zlib level 3 with client no-context-takeover. These are conservative interactive-latency defaults, not proof that a remote gateway flushes compressed streams correctly.

## XML

`pi-extension-utils/xml` builds and strictly parses one unique trailing XML document, extracts non-thinking assistant text, and neutralizes a finalized assistant message without importing Pi.

```ts
import { buildXmlDocument, parseTrailingXml } from "pi-extension-utils/xml";

const example = buildXmlDocument("reflection", [
  { name: "type", value: "NO_ISSUE" },
]);
const result = parseTrailingXml(`Checked.\n${example}`, "reflection");
```

## Pi inquiry

`pi-extension-utils/pi-inquiry` creates correlated hidden inquiry and fold messages, neutralizes inquiry assistants, and registers provider-context folding. Business validation and retry policy remain in the consuming extension.

`createInquiryRuntime(namespace).attempt(n)` returns one pure terminal handle with immutable correlation and `pending | sent | completed | cancelled` state. It matches only its exact prompt, blocks capture after terminal cancellation, makes completion first-terminal-wins, and makes cancellation idempotently return the same remove-fold for retry. Its `neutralize()` helper clears assistant content while preserving exact correlation. Context folding removes an aborted exchange without a fold marker only when the assistant was neutralized with that exact correlation. The utility does not import Pi types, call `ctx.abort()`, enqueue user input, or decide business outcomes.

## Pi agent state

`pi-extension-utils/pi-agent-state` provides one dependency-free live probe over Pi's public extension context. `probePiAgentState(ctx)` queries `ctx.isIdle()` and, when available, `ctx.hasPendingMessages()` exactly once per call and returns `{ idle, busy, pendingMessages }`.

Call it at each relevant public Pi event instead of inferring busy/idle from event names. The helper deliberately owns no cache, lifecycle state machine, timers, cross-process aggregation, or watchdog policy; those remain with the consuming extension.

```ts
import { probePiAgentState } from "pi-extension-utils/pi-agent-state";

pi.on("agent_start", (_event, ctx) => {
  const state = probePiAgentState(ctx);
  publishBusy(state.busy);
});
```

## Preempt takeover

`pi-extension-utils/preempt-takeover` provides a dependency-free capture-and-reissue state machine for user input that preempts a plugin-owned hidden run (a decision/reflection inquiry the plugin aborts on user takeover).

pi-coding-agent 0.85.1 made `ctx.abort()` asynchronous: a user input arriving while the hidden run is still streaming is enqueued as `steer` into that run and silently dropped when the abort settles. To avoid losing user input, the host returns `handled` from its input hook for the takeover, captures the text in `PreemptTakeover`, and re-issues it as a fresh user turn once the host is idle.

The module owns only the decisions and captured state; aborting the run, choosing the input-hook action, and calling `sendUserMessage` stay in the consuming plugin's adapter. It holds a single pending takeover and guards re-entry by exact text match.

```ts
import { PreemptTakeover } from "pi-extension-utils/preempt-takeover";

const takeover = new PreemptTakeover();

pi.on("input", (event, ctx) => {
  // Let a re-issued takeover through untouched.
  if (takeover.isReissuedTakeover(event.text)) return { action: "continue" };
  if (!ownsActiveHiddenRun()) return { action: "continue" };
  takeover.capture(event.text);
  ctx.abort();
  return { action: "handled" };
});

pi.on("agent_settled", async (_event, ctx) => {
  const text = takeover.takeForReissue();
  if (text !== null && ctx.isIdle()) await pi.sendUserMessage(text);
});
```

## Private inquiry

`pi-extension-utils/private-inquiry` runs one bounded private question in a fork of the current Pi session that the user and other extensions cannot reach. It is the private-decision core proven in pi-continue-watchdog, shared so consumers do not reinvent it. The consumer owns scheduling, prompts, payload validation, review and publication; this entry owns the mechanism:

- full fork of the parent session from a frozen anchor (`captureAnchor()` picks the latest replayable entry, skipping an open tool batch; no anchor is a typed `PrivateInquirySetupError`, never a fresh or pruned fallback), with the selected provider/model/thinking;
- one owned private result file per whole attempt, reset to `{}` before every terminal answer, opened no-follow, and joined to the child's own response; the file is the only result transport, with no acknowledgement request after the write;
- same-child correction bounded by `invalidAttemptLimit` (default 3), with typed `decision`, `decision-failed`, `cancelled` and `execution-error` outcomes;
- opt-in `wholeAttemptLimit` (default 1, including the initial attempt). A failed attempt is cleaned up before a fresh child retries the same captured inputs. A ready runtime or lazy `runtime(attempt)` acquisition is supported; only the final outcome is returned. Abort and staleness are terminal, and caller-owned publication is not retried;
- the private runtime inspects the native branch in memory and writes sanitized JSONL one record at a time. If `fork` still hits a Node string, buffer or file size limit, the executor returns a setup error with `forkSizeLimit: true` and the available evidence instead of copying the same branch again. Classification uses the error code or a wrapped cause, not message text;
- `profile`: `result-write-only` (default), or `read-only-evidence`, which also admits helper-only batches of built-in `read`/`ls`/`grep`/`find` under one operation-wide allowance (default 10); mixed, duplicate, unknown or over-budget batches execute nothing;
- `retryPolicy`: `"disabled"` or `"native"` Pi provider retry for the child;
- aborting `signal` aborts the exact child immediately, including an in-flight provider stream or helper subprocess; `isCurrent()` is the checkpoint backstop, checked at every awaited boundary and before the result commits. A late result never commits, and the parent session and other runs are never aborted. Consumers abort `signal` as soon as they observe a revocation event.

Terminal decision/failure results carry additive `session` evidence (a late-cancelled result may return without it): `{ kind: "available", path }` is the exact child's native fork JSONL, verified as an absolute regular readable file after child settlement (the file lives under `<parent-session-name>/forks/<run-id>/`, outside the owned result directory that is always removed); `{ kind: "unavailable", reason }` reports `no-session`, `missing`, `not-regular-file`, `unreadable` or `not-absolute` — never an invented or unverified path. A `WatchdogForkSetupError` thrown by the runtime after the fork file exists still carries its real `sessionFile` locator. Retained sessions are local diagnostic evidence only: no upload, no replay, no restored authority.

```ts
import { captureAnchor, runPrivateInquiry } from "pi-extension-utils/private-inquiry";

// Load the runtime from the extension's own TypeScript source so Pi's loader transpiles it;
// the only call that loads Pi and the private runtime.
const { createWatchdogRuntime } = await import("private-inquiry-subagents-runtime/watchdog-runtime");
const runtime = createWatchdogRuntime();
const result = await runPrivateInquiry({
  runtime,
  fork: { parent: ctx.sessionManager, parentProviderRegistry: ctx.modelRegistry, cwd: ctx.cwd, model: "provider/id", retryPolicy: "native", anchorId: captureAnchor(ctx.sessionManager), profile: { kind: "read-only-evidence" } },
  signal,
  isCurrent: () => stillOwned,
  validate: (payload) => (isVerdict(payload) ? { valid: true, value: payload } : { valid: false, error: "explain the fix" }),
  prompt: () => "Review the work, then write the result file.",
  correction: (error) => `Invalid result: ${error}`,
});
```

Requirements and installation: Linux, macOS or Windows (the result file is opened with `O_NOFOLLOW` where available, and on every platform the opened descriptor must match the link-free `lstat` identity of the exact designated path; a link, junction or other replacement is an `execution-error`, never followed), Pi `>=1.3.0` (needed only by this entry). The file-mode runtime is the optional package `private-inquiry-subagents-runtime` 0.91.0: `pi-subagents` pinned to commit `ada4dc147625ea31552940842c69357b9e1c5483` under that private package name. It is not required by `transport` or the other entry points. A private-inquiry consumer must declare that package as a root dependency at the same pin:

```json
{
  "dependencies": {
    "private-inquiry-subagents-runtime": "https://github.com/nicobailon/pi-subagents/archive/ada4dc147625ea31552940842c69357b9e1c5483.tar.gz"
  }
}
```

These entry-specific requirements are documented rather than package-level peer dependencies: npm cannot scope a peer range to one entry point, and even an optional peer can make a transport-only consumer fail resolution when its Pi major is older. When that optional runtime is present, `postinstall` runs `scripts/prepare-private-runtime.mjs`, which verifies the upstream source hashes, applies the reviewed patch in `patches/pi-subagents-0.91.0`, strips public Pi discovery metadata and refuses a symlinked or shared runtime copy. Private-inquiry consumers therefore need lifecycle scripts enabled. When it is absent, the install-time script cleanly skips patching so transport-only consumers do not need the private runtime. This repository's own `prepack` runs the script with `--required` and still fails if its development copy is missing. The runtime package ships TypeScript source, so a Pi extension must import `private-inquiry-subagents-runtime/watchdog-runtime` itself, from its own `.ts` entry graph. Pi's loader transpiles only the extension's graph. `createPrivateRuntime()` imports it from this package's compiled `dist`, and Node refuses to strip types under `node_modules`, so it works only where the host transpiles dependencies (tsx, Bun, Deno), as in this package's tests. This is installation and module isolation inside one Pi process, not an OS sandbox.

## Private inquiry feedback

`pi-extension-utils/private-inquiry-feedback` has no Pi host imports. File-mode callers can use `buildInquiryCorrection(rejection, { kind: "file" })` with the structured reason supplied as the third `correction` argument. The runner adds the usual owned result-file marker. Callers can render scoped `onProgress` snapshots with `formatInquiryProgress` and pass approved final error text and verified session evidence to `formatInquiryFailure`. The caller still owns UI placement, disclosure, and publication.

A consumer with an existing in-memory transport can use `runMemoryPrivateInquiry`. Its `runAttempt` callback owns each fresh child's lifetime, tools, validation, and operation-wide budgets. The callback receives only the previous invalid submission's safe rejection, never an execution error as a correction. This entry does not allocate a result file or initialize the file runner.

## Runtime support

process-domain relies only on the portable `node:net`/`node:crypto` surface and runs the same TypeScript on Node.js, Bun, and Deno, including their standalone compiled forms. The same full liveness/reconnect acceptance file runs under all three hosts (`test:acceptance`, `test:acceptance:bun`, and `test:acceptance:deno`). The Deno harness uses `Deno.kill()` for Unix stop/continue signals because Deno 2.9.5's `node:child_process` shim incorrectly treats `killed` as a one-shot guard: after a successful `SIGSTOP`, `ChildProcess.kill("SIGCONT")` returns `false` without sending the signal. This is a Deno Node-compatibility bug, not a transport limitation. Compiled Bun and Deno host startup smoke tests are also verified.

## Development

```sh
npm ci
npm run setup:private  # installs the optional private runtime only for this development checkout
npm run check          # also runs setup:private first
```

The private runtime is deliberately not a devDependency in the manifest. npm prepares every Git dependency with dev dependencies when lifecycle scripts exist; keeping the runtime outside the manifest prevents a transport-only Git-pin consumer from fetching it into npm's temporary preparation checkout. `npm run setup:private` installs the exact reviewed pin with `--no-save --no-package-lock` for local development, and strict `prepack` still fails if that copy is absent.

## License

Licensed under [AGPL-3.0-only](LICENSE). Code contributed before 0aae12b was released under the MIT License (see [LICENSE-MIT](LICENSE-MIT)); those notices are retained.
