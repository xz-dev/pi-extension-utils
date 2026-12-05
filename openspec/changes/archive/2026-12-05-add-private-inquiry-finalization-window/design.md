## Context

Ask drives its own per-round model loop (`pi-audit-ask/audit/index.ts`) inside the shared memory-attempt wrapper. File consumers call `runPrivateInquiry`; the packaged Pi child adapter owns helper admission, and Reflect also has an OMP adapter. The outer attempt runner sees a settled outcome, often too late to prompt the child that collected the evidence. See `proposal.md` for the motivation.

## Goals / Non-Goals

**Goals:** One definition of when the five rounds start, what counts, and when control returns to existing policy; an equivalent result-only boundary in each adapter. Keep completed evidence visible to the same child.

**Non-goals:** No extra evidence calls, new result channel, new business verdict, public configuration UI, extension to parent-session watchdog thresholds, or changes to native provider retries. A normal submission before the limit takes the existing path.

## Decisions

1. **Add the window after, not inside, the work allowance.** The first model request after exhaustion carries an explicit instruction naming the permitted result action. Ask's round 10 can still investigate or submit; round 11 is the first prompted result-only round. If it succeeds, there is no round 12. A warning five rounds early would shorten useful investigation; raising the investigation limit would just postpone the same failure.
2. **Separate the shared transition from local enforcement.** Keep a small operation-scoped window counter in the common inquiry layer; do not replace the different model drivers. The adapter that observes the last work unit reports exhaustion before requesting another response, preserves prior tool results, supplies the result-specific instruction, and enforces result-only access. The outer retry runner alone cannot do this. For file adapters, this includes the Pi runtime shipped by the package and Reflect's OMP runtime, not only the host validator.
3. **Charge one requested model round, not one tool or whole attempt.** The first prompted request counts as round one; a batch or a provider transport retry is not another finalization round. Each normally settled but invalid response within the window uses one slot, not one format or whole-child retry. Give safe existing rejection feedback where available. At the cap, hand the last invalid outcome to existing policy once. Later authorized corrections or replacements do not regain investigation or receive a fresh window. Setup, model or file execution failures keep their normal classification; cancellation or stale ownership takes priority. Validate fresh output per round, never an earlier file or an unaccepted tool call.
4. **Preserve consumer budgets and transports.**

   | Consumer | Boundary and result |
   | --- | --- |
   | Ask | Ten investigation model rounds shared across replacements; accept only one valid `submit_question_audit` call. No memory-to-file conversion. |
   | Todo | Four executed evidence calls, potentially in fewer than four responses; submit the designated file for the requested task IDs. |
   | Reflect | The configured helper-call budget (currently ten); Pi and OMP must both prompt before the next model response and accept only the designated reflection file. |
   | Continue | Already result-only. Keep the explicit file instruction from the first request. No helper allowance is allocated or exhausted, so the ordinary three-invalid-answer path does not open a five-round window. Verify this through the shared dependency rather than inventing a new loop threshold. |

   For helper profiles, reaching zero after an admitted batch triggers the prompt. A too-large batch when some allowance remains is rejected atomically by the existing admission policy; it is not a completed last work unit. Restrict execution as well as the advertised tools so a fabricated or mixed call has no effect.

## Risks / Trade-offs

- More model requests are possible on a genuinely stuck inquiry. Bound the window once per logical operation; short-circuit on success, cancellation or execution failure. No acknowledgement turn after a valid submission.
- Pi's child loop may automatically request another response after tool execution. Place the boundary before that request, not after it returns invalid; test the actual prompt and executed effects on each backend.
- Version skew could leave one consumer on the old behavior. Land the shared API and packaged runtime first, then update each consumer's pin and lockfile to that tested revision. Coordinate consumer-local spec deltas and tests in their own repositories; this repo-local change tracks the joint acceptance gate, not cross-repository write permission. Rollback uses the matching previous shared pin and adapter code together.
