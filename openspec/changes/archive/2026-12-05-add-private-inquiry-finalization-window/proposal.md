## Why

A private agent can reach the end of its investigation with enough evidence to answer but no explicit request to submit now. Rejecting its next response or replacing its child just to deliver that instruction wastes retries and can discard the evidence it needs.

## What Changes

- Keep the full existing work allowance. At its boundary, prompt the current child to finish through the consumer's existing result channel. Allow up to five result-only model rounds by default, stopping on the first validated result.
- Account for those rounds separately from investigation, format corrections and whole-child retries. Keep cancellation, execution failures and result validation authoritative.
- Deliver the shared behavior and all four direct consumer integrations together. Sync the affected downstream specifications, dependency pins, lockfiles and acceptance tests; a library-only change is not complete.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `private-inquiry-runtime`: add a bounded post-limit finalization phase for file and memory adapters without conflating work limits, submission transports or retry policies.

## Impact

`pi-extension-utils` owns the shared contract and its packaged private runtime adapter. `pi-audit-ask` counts investigation rounds and accepts a private submit tool; `pi-audit-todo` and `pi-reflect-watchdog` count evidence calls and accept a designated file. Reflect also has an OMP runtime to align. `pi-continue-watchdog` uses a result-only decision profile: adoption must preserve its independent invalid-answer limit. Changes concern private inquiries only, not the parent agent loop, public tool APIs or provider retry policy.
