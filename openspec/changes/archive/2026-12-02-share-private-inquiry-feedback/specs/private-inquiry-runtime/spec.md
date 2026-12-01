## ADDED Requirements

### Requirement: Share retry transitions without changing submission authority
The shared inquiry module SHALL own the bounded transition between accepted result, normally completed invalid submission, setup failure, execution failure, and cancellation for both its established file path and an explicitly selected caller-owned in-memory submission adapter. The adapter SHALL supply its result authority, qualified child, response handling, and validation; the module SHALL NOT grant tool permissions, invoke parent tools, publish business results, or change any caller's retry defaults. An in-memory submission SHALL NOT create a temporary result file or a retained session path merely for compatibility. Same-child correction or whole-child replacement SHALL occur only within the caller's configured limits, after verifying currentness and settling the preceding work. Retry SHALL NOT replenish a shared operation-level allowance or convert native provider recovery into a format correction.

#### Scenario: File transport preserves same-child correction
- **WHEN** the file-mode child normally completes an invalid answer and the caller still authorizes a correction
- **THEN** the correction runs in the same child with the same guarded designated file and existing allowance, without treating prose or function arguments as a file result.

#### Scenario: Structured memory submission preserves Ask policy
- **WHEN** the in-memory adapter selects fresh-child retries and rejects a malformed structured verdict after spending investigation rounds
- **THEN** the next authorized child receives the targeted correction and only the remaining rounds
- **AND** no correction prompt is issued inside the old child, no file is allocated, and an adapter-authorized submission remains available after the investigation allowance is exhausted.

#### Scenario: Cancellation during settle
- **WHEN** either adapter loses currentness after a failed attempt but before replacement or handoff
- **THEN** it opens no new child and produces cancellation rather than a publishable result or terminal-failure diagnostic.

### Requirement: Report the rejection reason at the source
For a normally completed rejected response, the shared path SHALL preserve a safe structured reason where the admission gate or validator can determine one, distinguishing missing submission, mixed or multiple submissions, forbidden tools, wrong designated target or invalid arguments, duplicate evidence, exceeded evidence allowance, and consumer schema rejection as applicable to the transport. The shared correction builder SHALL describe the specific rule and the next permitted submission action, with only approved bounded rule, field or item information from the consumer. It SHALL NOT rely on parsing English errors for classification, echo raw payloads or private tool arguments, weaken pre-effect rejection, or send provider/setup/storage failure text back as format feedback.

#### Scenario: Rejections require different corrections
- **WHEN** the file adapter receives a mixed write/evidence response and later a lone write targeting the wrong file
- **THEN** both batches are suppressed before effects and the correction identifies the different rule each time, directing one designated write without disclosing the unintended destination.

#### Scenario: Older or opaque adapter provides no safe detail
- **WHEN** the adapter can confirm invalid submission but provides no classified safe reason
- **THEN** the correction uses a safe generic reason and identifies the configured submission mechanism without guessing the cause.

### Requirement: Provide safe progress and final diagnostic formatting
The shared module SHALL expose best-effort presentation-neutral observations scoped by operation and attempt, identifying actual phase, elapsed origin, and distinct whole and terminal-answer ordinals and limits when known. It SHALL NOT treat scheduling, helper-only work, or provider-native recovery as another terminal answer. Any helper or stream detail SHALL be limited to admitted tool names or approved content-free kind/count. Shared formatting SHALL support caller-owned disclosure, display-column limits, and an optional two-row final-error preview with safe in-width truncation; any verified full evidence path SHALL remain separate. A terminal diagnostic SHALL use only final-attempt evidence and context, and cancellation or recovery SHALL NOT yield one. The library SHALL NOT persist progress, mount UI, notify, or grant result authority; observer failure SHALL NOT affect retries or settlement.

#### Scenario: Progress separates correction and whole replacement
- **WHEN** file-mode correction starts and subsequent exhaustion begins a fresh child
- **THEN** observations identify both the new answer ordinal and later child ordinal without resetting elapsed origin or exposing private output.

#### Scenario: A later setup failure has no child evidence
- **WHEN** an earlier attempt has retained JSONL and the final attempt fails during setup before a child exists
- **THEN** formatting reports the final outcome and absence of evidence, never that earlier path.

#### Scenario: The caller restricts diagnostic disclosure
- **WHEN** the caller does not allow a provider preview or the current adapter is memory-only
- **THEN** the formatter omits that preview or reports no file evidence as applicable without synthesizing a path or copying private bytes.

## MODIFIED Requirements

### Requirement: The designated regular file is the only result transport
The established file-mode adapter SHALL allocate an operation-owned private temporary result location and initialize the regular result file to `{}` before each terminal result attempt. Prior admitted writes SHALL settle before reset or reuse. A file-mode candidate SHALL come only from one complete JSON object read after the current attempt's own normally completed assistant response and admitted write. Inherited responses, stale files, prose, stdout, tool-result text, function arguments and alternative paths SHALL NOT supply or repair a file-mode result. File operations SHALL reject symlink/non-regular replacements using no-follow descriptor checks. Filesystem/setup errors SHALL remain typed execution failures. Temporary files SHALL grant no restart authority or durability claim. The explicit caller-owned in-memory adapter is a distinct transport and SHALL NOT serve as a fallback for a file-mode failure.

#### Scenario: A previous response wrote a valid object
- **WHEN** the next authorized result attempt starts
- **THEN** its file is reset after prior writes settle and the old object cannot become the new result.

#### Scenario: Assistant only prints JSON
- **WHEN** a normally completed terminal response leaves the file as `{}` and prints valid-looking JSON
- **THEN** file validation rejects the attempt without accepting the printed object.

#### Scenario: The result target is replaced by a link
- **WHEN** the result path resolves to a symbolic link or non-regular file
- **THEN** the target is not followed and the operation fails as execution rather than asking the model to repair host storage or trying an alternate transport.
