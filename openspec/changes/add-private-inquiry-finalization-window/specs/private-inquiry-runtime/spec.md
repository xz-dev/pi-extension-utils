## ADDED Requirements

### Requirement: Prompt the same child to finalize after work exhaustion

When a private inquiry uses the last unit of its investigation allowance without producing an accepted result, its next model request SHALL explicitly instruct the same child to submit now using the consumer's designated result channel and the evidence already obtained. From that request onward, no more investigation tools SHALL be offered or executed. The finalization window SHALL allow at most five model rounds by default for the logical operation, including the first prompted request. The first valid submission SHALL finish the inquiry immediately without an acknowledgement round. These rules SHALL apply to both caller-owned in-memory and designated-file submissions, without weakening admission or validation.

#### Scenario: Ten investigation rounds followed by immediate submission
- **WHEN** Ask receives helper calls in its tenth investigation round without a verdict
- **THEN** it delivers the permitted tool results and prompts the same child in round eleven to submit via the private result tool alone
- **AND** a valid verdict in round eleven ends the review with no retry and no twelfth round.

#### Scenario: Last helper batch exhausts the allowance
- **WHEN** a Todo or Reflect child spends its remaining helper-call allowance in a single admitted batch
- **THEN** all admitted results remain visible and the next model request explicitly asks for the designated result file without waiting for a prohibited helper request to fail
- **AND** neither a subsequent helper call nor a mixed helper-and-write batch executes any effect.

#### Scenario: Early submission does not incur a window
- **WHEN** the child submits a valid result within its existing investigation allowance, including the last permitted investigation round
- **THEN** the inquiry completes without a finalization prompt, extra response or retry.

#### Scenario: Window expires without a valid submission
- **WHEN** all five result-only rounds in the default window end without an accepted submission
- **THEN** there is no sixth window round; existing failure or retry policy receives the final invalid outcome once
- **AND** neither corrections nor replacement children replenish the window or restore spent investigation allowance.

#### Scenario: Cancellation or execution failure during finalization
- **WHEN** the owner cancels the operation or the child becomes stale before a finalization result commits
- **THEN** existing cancellation handling prevents any further prompt or handoff, and a late result is discarded
- **WHEN** a provider or result-file execution error occurs instead
- **THEN** it goes directly to the existing execution-error policy, not to another grace round as if it were an invalid answer.

## MODIFIED Requirements

### Requirement: Format correction is bounded within the same child

Each inquiry SHALL allow at most three consumed terminal result attempts, with safe concrete validator feedback, reset and correction inside the original child. Each terminal attempt SHALL stop after its one completed response and admitted write, without a post-write acknowledgement response. Outside a post-limit finalization window, text-only terminal responses and rejected batches SHALL remain bounded invalid attempts; helper-only progress SHALL spend helper allowance instead of silently creating unlimited responses. Within the window, each normally settled invalid response SHALL use one window slot, without charging a separate format or whole-child retry for that round. File validation SHALL consider only that round's result. Provider transport retries SHALL NOT be advertised as format attempts or guaranteed single HTTP requests. A consumer-authorized follow-up inquiry SHALL reuse the same child; consumer policy SHALL bound business follow-ups without the shared module performing review or choosing verdicts.

#### Scenario: Invalid fields become valid
- **WHEN** the first terminal result is invalid and the next authorized response writes a valid object after concrete feedback
- **THEN** the child identity is unchanged and the caller receives no intermediate valid handoff.

#### Scenario: Three terminal attempts are invalid
- **WHEN** an inquiry consumes three invalid terminal results outside the window
- **THEN** it returns one exhausted-result outcome without a fourth result request; a result-only Continue decision does not enter a window merely because it has no helpers.

#### Scenario: The consumer authorizes reconsideration
- **WHEN** a consumer permits a second inquiry after its own review policy
- **THEN** that inquiry reuses the child without the shared module selecting an action or resetting consumer business limits.

#### Scenario: Valid submission on the last window round
- **WHEN** four finalization responses fail validation and the fifth contains a fresh valid designated result
- **THEN** the result is accepted from that child and no format retry, replacement child or further window round is needed.

### Requirement: Share retry transitions without changing submission authority

The shared inquiry module SHALL own the bounded transition between accepted result, normally completed invalid submission, setup failure, execution failure, and cancellation for both its established file path and an explicitly selected caller-owned in-memory submission adapter. The adapter SHALL supply its result authority, qualified child, response handling, and validation; the module SHALL NOT grant tool permissions, invoke parent tools, publish business results, or change any caller's retry defaults. An in-memory submission SHALL NOT create a temporary result file or a retained session path merely for compatibility. Same-child correction or whole-child replacement SHALL occur only within the caller's configured limits, after verifying currentness and settling the preceding work. Before triggering retry for an invalid submission within the post-limit window, the adapter SHALL use the remaining result-only rounds in the current child. Retry SHALL NOT replenish a shared operation-level allowance or convert native provider recovery into a format correction.

#### Scenario: File transport preserves same-child correction
- **WHEN** the file-mode child normally completes an invalid answer outside the window and the caller still authorizes a correction
- **THEN** the correction runs in the same child with the same guarded designated file and existing allowance, without treating prose or function arguments as a file result.

#### Scenario: Structured memory submission preserves Ask policy
- **WHEN** the in-memory adapter selects fresh-child retries and rejects a malformed structured verdict during investigation before entering a finalization window
- **THEN** the next authorized child receives the targeted correction and only the remaining rounds
- **AND** no correction prompt is issued inside the old child, no file is allocated, and an adapter-authorized submission remains available after the investigation allowance is exhausted.

#### Scenario: Cancellation during settle
- **WHEN** either adapter loses currentness after a failed attempt but before replacement or handoff
- **THEN** it opens no new child and produces cancellation rather than a publishable result or terminal-failure diagnostic.
