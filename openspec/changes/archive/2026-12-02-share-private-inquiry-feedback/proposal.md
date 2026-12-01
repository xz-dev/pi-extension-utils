## Why

Three plugins share the private inquiry runner but still translate its failures, corrections, and progress separately. Ask implements a separate retry loop for its in-memory reviewer. Repeated ambiguous warnings in TODO audit exposed the cost: neither the operator nor the reviewer can reliably tell what failed or whether the next step is a correction or a new child.

## What Changes

- Share bounded retry transitions, source-classified rejection reasons, actionable correction prompts, content-free progress, and terminal diagnostic formatting through the existing private inquiry package.
- Keep designated-file submission unchanged for TODO, Reflect, and Continue. Give Ask an explicit in-memory structured-submission adapter, without moving its tools, model dispatch, or publication policy into the library.
- Keep scheduling, tool permissions, provider policy, budgets, validators, publication, and disclosure decisions consumer-owned. The library does not mount UI, emit notifications, register tools, or introduce a global coordinator.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `private-inquiry-runtime`: Share lifecycle and feedback across existing file mode and an explicit caller-owned in-memory adapter; preserve file-mode authority and existing consumers' defaults.

## Impact

`src/private-inquiry/core.ts`, its public entry and tests, and the shipped private runtime patch are affected. Existing portable entry points and installed host SDK identity remain unchanged. The linked change set is coordinated here; each delta spec and task list remains owned by its repository.

| Repository | Change | Dependency |
| --- | --- | --- |
| `pi-extension-utils` | `share-private-inquiry-feedback` (this change) | Shared contract and installable artifact |
| `pi-audit-todo` | [`align-private-audit-feedback`](https://github.com/xz-dev/pi-audit-todo/blob/master/openspec/changes/archive/2026-12-02-align-private-audit-feedback/proposal.md) | Validated shared artifact |
| `pi-continue-watchdog` | [`adopt-shared-private-inquiry-feedback`](https://github.com/xz-dev/pi-continue-watchdog/blob/master/openspec/changes/archive/2026-12-02-adopt-shared-private-inquiry-feedback/proposal.md) | Same shared artifact |
| `pi-reflect-watchdog` | [`adopt-shared-private-inquiry-feedback`](https://github.com/xz-dev/pi-reflect-watchdog/blob/master/openspec/changes/archive/2026-12-02-adopt-shared-private-inquiry-feedback/proposal.md) | Same shared artifact |
| `pi-audit-ask` | [`adopt-shared-private-inquiry-feedback`](https://github.com/xz-dev/pi-audit-ask/blob/master/openspec/changes/archive/2026-12-02-adopt-shared-private-inquiry-feedback/proposal.md) | Same shared artifact plus Ask's existing audit and presentation contracts |

The links resolve in sibling checkouts; repository and change IDs identify the targets independently of checkout layout. One implementer in the initiating session will execute the linked changes in the order in `design.md`, after explicit apply approval.
