## Context

`src/private-inquiry/core.ts` currently owns one temporary result location and child. Its inner loop corrects invalid own responses, and its cleanup verifies retained native-session evidence. `src/private-inquiry.ts` exports the consumer API. The pinned runtime already enforces the helper ceiling per child and exposes `helperCalls`; neither the runtime nor the consumer validators need a new global retry setting.

## Goals / Non-Goals

- Separate a logical operation from an owned fork and preserve the existing no-opt-in call path.
- Keep frozen inputs, native provider recovery, result validation and cancellation semantics. Leave scheduling, publication, terminal UI and accepted-child policy with the consumers.

## Decisions

1. Wrap the existing single-attempt execution in one opt-in driver. Accept the existing ready runtime or a lazy attempt-time factory; cache and dispose the extension-lifetime runtime in the consumer, not in the wrapper. Give consumers the one-based whole-attempt ordinal at the acquisition/observation boundary so they can bind child telemetry. Do not propagate answer corrections into the prompt history of the next attempt. A default of one preserves existing caller behavior without requiring package-wide migration.
2. Recheck the same signal/currentness before acquisition, after awaited setup/cleanup and before handoff. Abort/staleness wins over a racing error. Keep result and temp-file ownership inside the single attempt; do not start the successor before drain or quarantine. In opted-in execution, capture otherwise escaping errors while the attempt owns its session locator so the last failure can use the existing evidence verifier. A pre-fork throw has no child evidence. Do not let observers create another request or alter result authority.
3. Carry the initial helper allowance in the outer driver and pass the remaining count into each fork. Read the drained child's admitted count once before discarding it. A definitely pre-fork failure spends zero; if a child may have executed and its count is unavailable or invalid, give the next attempt no helper allowance rather than granting it back. Result writes remain independently admitted. Keep native transport retries and invalid terminal response counts separate. A typed failure after the last allowed answer goes to the outer driver, not a fourth prompt in that child.

## Risks / Trade-offs

- Extra provider requests and latency are bounded by an attempt count, not an end-to-end deadline. Preserve exact cancellation; no additional retry delay or provider setting is added.
- Reusing a result file or accepting an earlier session locator could misattribute a decision or a failure. Test distinct attempt files and last-attempt provenance, including a final setup failure after an earlier retained file.
- Optional observation can displace the original error if it throws. Keep telemetry best-effort and final result selection independent from UI callbacks.

## Migration Plan

Ship the shared API and tests with the default unchanged, then provide a cleanly installable revision to TODO and Reflect. Each consumer opts in separately and can revert its own adapter and pin. No persisted data migration or public runtime package installation is required.
