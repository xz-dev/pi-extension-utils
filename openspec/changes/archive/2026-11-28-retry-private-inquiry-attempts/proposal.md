## Why

Private inquiries can correct an invalid answer inside a child, but a terminal execution error or exhausted corrections currently ends the whole operation. TODO audit and Reflect need bounded recovery without duplicating the fork, cancellation and evidence-accounting logic in each consumer.

## What Changes

- Add an opt-in whole-attempt policy to `pi-extension-utils/private-inquiry`. Callers without the policy retain the existing single-attempt contract. TODO and Reflect will separately opt into three attempts total.
- Retry failures before decision handoff, including lazy runtime acquisition, typed execution failures, exhausted corrections and unexpected throws. An eligible retry is immediate after exact-attempt cleanup, reuses frozen source inputs, and starts a new child and result file. Cancellation or staleness stops the chain.
- Keep native provider retries and same-child format correction independent. A new child has a fresh terminal answer allowance, but all children in one logical operation share the original helper-call allowance.
- Return the winning result or the final failure and its own verified session evidence. The caller retains scheduling, user diagnostics and publication authority.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `private-inquiry-runtime`: define opted-in whole attempts, exact resource and result ownership, and the helper allowance across replacement children.

## Impact

`src/private-inquiry/core.ts`, the private entry's exported types and its core, evidence and packed tests. The consumer changes are `pi-audit-todo`'s `retry-private-audit-inquiries` and `pi-reflect-watchdog`'s `reflection-terminal-retry`. They will pin an installable revision separately. Existing callers, other utility entry points and the pinned runtime's native retry policy do not change by default.
