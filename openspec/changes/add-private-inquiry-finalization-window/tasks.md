## 1. Shared contract and adapters

- [x] 1.1 Add operation-scoped finalization accounting to the shared inquiry module. Test early submission, success on window rounds one and five, and exhaustion after exactly five invalid rounds; assert no retry is spent within the window and later authorized attempts do not reset it.
- [x] 1.2 Expose the shared boundary to caller-driven memory loops without creating files or allocating replacement children. Test one same-child prompted round with the prior evidence, rejection feedback for an invalid round, and no unaudited handoff.
- [x] 1.3 Integrate the boundary in the file-mode driver and the Pi child runtime shipped by the package. Use a scripted child through the installed entry to verify that the very next model request sees the instruction and result tool only, no helper or mixed batch executes, and stale file contents are never accepted.
- [x] 1.4 Exercise cancellation during transition and submit, stale ownership, provider error, write failure and exhausted-window fallback. Assert one terminal outcome, no late effects and unchanged retry classifications; run the shared `npm run check` gate.

## 2. Consumer integration and specification sync

- [ ] 2.1 In `pi-audit-ask`, adapt `audit/index.ts` and reconcile `question-audit` with the shared contract. Test rounds 10/11/15, unchanged child identity, no extra lookup, and no questionnaire publication without a validated verdict. Run `npm test`.
- [ ] 2.2 In `pi-audit-todo`, integrate the file-mode behavior and reconcile the forked maintenance audit spec. Test a batch that spends the last of four evidence calls, an explicit file prompt in the same child, no fifth helper, and no board update from an invalid result. Run `npm test`.
- [ ] 2.3 In `pi-reflect-watchdog`, align both Pi and OMP execution with `reflection-private-execution` and `reflection-response-contract`. Drive the final helper batch through each runtime and verify the same prompt timing, result-only permissions, five-round ceiling and cancellation. Run `npm run check` and the relevant end-to-end tests.
- [ ] 2.4 In `pi-continue-watchdog`, align `watchdog-private-fork-decisions` and the decision response contract with the result-only profile. Verify the initial prompt names the result file, no helper/window is invented, three invalid answers still exhaust the normal allowance, and unlock review/reconsideration stays bounded. Run `npm run check` and the relevant packed decision test.

## 3. Coordinated delivery gate

- [ ] 3.1 Point all four consumer manifests, lockfiles and applicable dependency approval entries at the same tested shared revision. Verify clean installs resolve that revision and the packaged child runtime, not a workspace link or stale install.
- [ ] 3.2 Record the shared and four consumer revisions, downstream spec changes, and passing checks. Verify the installed entry for each consumer against its boundary case in section 2, including both Reflect backends. Do not mark the umbrella change complete until all five repositories are accounted for.
