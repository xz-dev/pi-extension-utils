## 1. Shared private inquiry execution

- [x] 1.1 Implement opt-in whole attempts and lazy acquisition around `src/private-inquiry/core.ts`'s single-attempt boundary. Add core tests for first-attempt success, a setup reject then typed execution failure then success, three consecutive failures, and the unchanged one-attempt default. Assert acquisition/fork counts, frozen inputs, distinct result paths, and cleanup before the next fork.
- [x] 1.2 Enforce cancellation and currentness at acquisition, prompt, teardown and handoff. In core tests cancel during awaited acquisition, an active child run and drain, and exercise an abort or stale guard racing a throw. Assert that no unauthorized successor fork, prompt or result is handed off and that other operations are untouched.
- [x] 1.3 Keep a single helper allowance across children; verify 8 of 10 leaves 2, 3 of 4 leaves 1, denied batches spend nothing, and a valid write still works at zero. Preserve same-child text-only/wrong-tool corrections and native retry accounting. Under sustained invalid answers assert three child sessions, nine terminal answers, and no fourth request in any child. Run `npm run test:core`.
- [x] 1.4 Preserve final failure and verified native JSONL identity after cleanup, including when a callback throws after child creation. Test final available/unavailable evidence and a final no-fork failure after an earlier child retained a file, in `test/private-inquiry-evidence.node-test.ts`. Verify earlier evidence is not substituted and observers cannot change the outcome.

## 2. Package acceptance

- [x] 2.1 Update the private entry documentation and exports as needed. Extend `test/private-inquiry-packed-e2e.mjs` with a packaged retry-to-success case at the real runtime boundary; retain assertions for the no-opt-in caller. Run `npm run check` and record the installable revision plus the packed verification result for both consumers.

Verified: `npm run check` passed (58 core/evidence cases; packed default + recovery used five provider requests). Shared dependency pin: `4db1a196a2c01b96a344424b645e60936fde68bf`, available on `feat/private-inquiry-whole-retry` at `origin`.
