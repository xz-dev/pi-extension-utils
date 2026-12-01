## 1. Shared implementation

- [x] 1.1 Extract shared bounded transition handling from `src/private-inquiry/core.ts` for the existing file entry and explicit in-memory adapter. Test old default behavior, file same-child correction, memory fresh-child retry, cancellation during settle, and unchanged per-operation allowance across replacements.
- [x] 1.2 Pass typed safe rejection reasons from the maintained runtime patch and consumer validation into shared correction composition. Test missing, mixed/multiple, forbidden, wrong destination/arguments, duplicate, over-budget, and invalid-schema paths; verify rejected batches have no effect and no private arguments appear in feedback. Test provider/setup/storage failures and compatibility fallback separately.
- [x] 1.3 Expose operation-scoped observations and pure status/final diagnostic formatters. Test distinct counters, elapsed continuity, late/throwing observation isolation, final-only evidence, narrow/wide/invalid terminal widths, and caller-controlled redaction and path display.

## 2. Distributable artifact

- [x] 2.1 Run `npm run check` and supported portable-entry checks; verify the file-mode runtime patch and native SDK identity via a clean Git/packed install, and verify importing the memory-capable entry does not initialize the Pi runtime. Record exact installable package and runtime refs for all consumers. Stop if distribution needs authorization; do not treat a workspace link as a final pin.

Verified candidate: `xz-dev/pi-extension-utils#7c8ff2e2184d51c556815394549d433754d10eba`, using `nicobailon/pi-subagents#312082429bda07714fe0fe7729fe8d4935de4c5a` for the prepared file runtime. The remote Git pin and a clean production tarball install both resolve the expected artifacts.

## 3. Coordinated same-session verification

The single implementation owner proceeds through the linked repo-local apply workflows in `design.md`; the steps below do not extend this change's write roots or replace any consumer's own task ledger.

- [x] 3.1 Record the validated candidate and verification results from TODO, Reflect, Continue and Ask in that order. Check that each independently installs from the same shared revision and has passed its own tests and local OpenSpec acceptance criteria.

- [x] 3.2 Run the co-install smoke matrix under Pi and Reflect's host-specific OMP checks: distinct progress and cleanup, cancellation isolation, no added main turns or unauthorized results, intact budgets, and no Ask progress-triggered questionnaire/notification. Record outcomes in the initiating session and leave the joint change incomplete if an adapter or compatibility check is deferred.

| Consumer | Independent verification on the pinned revision |
| --- | --- |
| TODO | 410 tests and TypeScript check on the final cadence baseline; packed RPC registration on Pi 1.5.2. |
| Reflect | 242 unit tests and lint/typecheck/build; four stock packed Pi 1.7.0 scenarios and four packed OMP 19.3.0 scenarios, with no skips in either host run. |
| Continue | Lint/typecheck/build and 622 local tests passed (9 environment skips); 11 focused packed native cases passed without skips. |
| Ask | 976 tests passed; the memory adapter loads without the file runner or standalone watchdog. |

Stock Pi 1.7.0 co-install: clean installation of all four tarballs deduplicated to the exact shared Git pin above and prepared the exact file runtime pin. The scripted local provider observed TODO and Reflect streaming concurrently. Cancelling TODO closed only its child, cleared its progress, changed no board state and did not interrupt Reflect. Reflect removed its inquiry status and made exactly its existing authorized manual-reflection handoff. Ask used three private attempts, returned a safe failure, and neither opened a questionnaire nor emitted its display event; its private corrections did not appear in main context. Continue persisted one authorized native unlock without an additional main turn. The independent integration tests exercised each consumer's unchanged evidence/round limits and submission/reconsideration gates.
