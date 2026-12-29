# private-inquiry-runtime Specification

## Purpose

Provide one reusable private inquiry execution contract for Pi extensions, separating full-fork and file-result mechanics from consumer verdicts, scheduling and publication policy.

## Requirements

### Requirement: Private execution is independently imported and registered nowhere publicly
The shared package SHALL expose a separately imported private inquiry entry point without initializing it from existing entry points. Creating a private operation SHALL NOT register public result functions, subagent tools, commands, RPC/delegation bridges or agent catalogs. The child SHALL load only required execution hooks, not ambient extension factories, skills or context files. Required provider registrations SHALL be inherited without reloading their extension factories. Independent public subagents and same-named foreign tools SHALL remain unchanged. Isolation SHALL NOT be represented as an OS sandbox against trusted same-process code.

#### Scenario: Existing utility consumer imports the package
- **WHEN** a consumer imports an existing utility entry point without opening a private inquiry
- **THEN** no Pi runtime or private runner is initialized and no extension surface is registered

#### Scenario: Public subagents is independently installed
- **WHEN** both watchdogs and an independently installed public subagent extension are loaded
- **THEN** private execution works without replacing public registration, consulting public agent profiles or registering duplicate tools

### Requirement: Each owned session inherits a complete effective fork
Each whole attempt that reaches fork SHALL create a distinct private child from the consumer-qualified parent session and active source branch. The child SHALL inherit the parent's selected provider/model/thinking and full effective conversation, system state and declarations under native compaction, exclusions and compatibility rules. Consumer legacy-context projection SHALL remain possible without substituting a suffix or fresh conversation. Instructions and supplements SHALL follow inherited context. Unavailable full-fork state SHALL produce a typed setup failure for that attempt, never an alternate model or silent fresh/pruned fallback. Declarations SHALL NOT grant execution permission. No byte-identical provider payload or cache-hit guarantee is implied.

#### Scenario: Parent uses a non-default model after compaction
- **WHEN** a qualified parent uses a non-default model and retained native summary
- **THEN** its distinct child uses that selected model/thinking and eligible summary/active ancestry without sibling or excluded material

#### Scenario: A full fork cannot be constructed
- **WHEN** required source or compatible system state is unavailable
- **THEN** the attempt fails without inventing a result or consuming a format attempt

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

### Requirement: Execution distinguishes result-only and bounded-helper profiles
The caller SHALL select either designated-result-write-only execution or an explicitly admitted helper profile. Neither profile SHALL inherit arbitrary execution permission from parent declarations. A response containing a result write SHALL contain exactly that one admitted write and SHALL execute no helper or unrelated effect. Mixed, duplicate, unknown and alternate-path requests SHALL be rejected before any batch effect. The helper profile SHALL enforce one shared execution allowance (ten calls by default, or the configured profile limit) across all corrections and replacement children of a logical operation. An admitted helper-only response SHALL continue privately without treating its untouched file as a missing terminal result. Result writes SHALL remain available after helper exhaustion and SHALL spend no helper budget. There SHALL be no ambient extension loading or uncontrolled delegation fallback to obtain helper execution.

#### Scenario: Continue selects result-only execution
- **WHEN** the model requests a helper or another tool instead of its designated result write
- **THEN** no such effect executes and the response enters bounded invalid-result handling

#### Scenario: Reflect researches before submitting
- **WHEN** admitted helper-only responses execute up to ten calls and then a valid result write is requested alone
- **THEN** helper responses are not charged as missing results and the result can still be submitted

#### Scenario: A mixed helper and result batch is emitted
- **WHEN** one response requests both a helper and a result write
- **THEN** neither effect runs and that invalid response does not spend helper execution budget

#### Scenario: An eleventh helper is requested
- **WHEN** the helper allowance is exhausted
- **THEN** another helper cannot execute and denial cannot start an unbounded native tool-error follow-up loop

#### Scenario: A replacement inherits the remaining helper allowance
- **WHEN** the first child spends eight of the default ten calls and fails
- **THEN** the replacement can execute at most two further helper calls; an authorized write remains possible at zero.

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

### Requirement: Consumer validation and terminal failures remain separate
Payload validation and normalization SHALL be supplied by the consumer, not a shared watchdog action schema. The Interface SHALL distinguish accepted typed results, exhausted invalid results, cancellation/staleness and setup/provider/filesystem failures. Only normally completed own responses SHALL be validated. Provider errors and aborted outcomes SHALL NOT consume format or helper execution budget merely by occurring; admitted helper effects remain charged for actual execution. Supported native provider retry eligibility SHALL follow the consumer profile rather than a hard-coded global retry choice. Optional audit observations SHALL neither mutate accepted results nor add model calls, charge budgets or gate execution when they fail.

#### Scenario: Two consumers use different payloads
- **WHEN** Continue supplies its action/reason validator and Reflect supplies its five-field validator
- **THEN** each receives its own typed accepted result without importing the other's policy or normalization

#### Scenario: Provider execution fails
- **WHEN** an own response ends with an authoritative provider error rather than a normal result
- **THEN** that failure follows the configured native retry or typed execution-failure path, not a missing-field correction

#### Scenario: Optional audit fails
- **WHEN** a safe observation callback throws or attempts to mutate its supplied candidate
- **THEN** the accepted result and execution/format accounting remain unchanged

### Requirement: Cancellation revokes exact-child authority before draining work
An abort or false currentness guard SHALL revoke the operation's result, retry and publication authority before awaiting exact-child cancellation. The shared module SHALL drain or quarantine admitted work before file reset/reuse/removal, clean only its own resources and make repeated cancellation/disposal harmless. It SHALL never abort an unrelated parent run. Late responses, helper completions and files SHALL remain inert. Completed external effects SHALL NOT be represented as rolled back. Source qualification, native scheduling, durable receipts and outcome publication SHALL remain consumer-owned.

#### Scenario: Cancellation races a write
- **WHEN** cancellation occurs while an admitted write is in flight
- **THEN** authority is already revoked, cleanup waits or quarantines that writer, and its late file cannot authorize another attempt

#### Scenario: Another watchdog has live work
- **WHEN** one consumer cancels its private operation while another consumer or ordinary parent is running
- **THEN** only the owned child is cancelled and other work remains unaffected

### Requirement: New entry packaging preserves existing entry behavior
The single shared package SHALL deliver the private runtime and required pinned patch through clean Git and packed installations without developer-checkout imports, global mutation, shared-cache inode mutation or public plugin installation. Only the private entry SHALL require supported Pi >=1.3.0 host capabilities. Existing utility entry points SHALL retain their supported behavior and portable-host contracts without importing Pi execution. Package installation dependency growth SHALL be documented accurately; isolated loading SHALL NOT be described as zero installation dependencies. Installed execution SHALL use the compatible host SDK identity rather than a bundled second host.

#### Scenario: Clean installed watchdog loads the private entry
- **WHEN** a production-only Git or packed consumer is installed without a public subagent plugin
- **THEN** the private runtime is usable from installed assets and host SDK identity is preserved

#### Scenario: Existing portable utility consumer is verified
- **WHEN** supported existing utility acceptance cases run on Node.js, Bun and Deno
- **THEN** their previous contracts remain valid and no private Pi execution is initialized by their imports

### Requirement: Consumers opt in to bounded whole-inquiry retries
The private inquiry entry SHALL run one whole attempt by default. A consumer MAY opt into a larger bounded attempt count and supply lazy runtime acquisition inside the attempt boundary. In opted-in mode, runtime acquisition failure, retryable execution failure, exhausted result correction and unexpected inquiry throws before result handoff SHALL qualify for the next attempt without matching error text. The next attempt SHALL start immediately after the previous attempt drains or its work is quarantined and its transient files are cleaned. It SHALL use the same captured parent, anchor, provider/model/thinking, and consumer input, with a new child and private result location if execution reaches those stages. The shared executor SHALL stop on an accepted decision, abort, typed cancellation or lost currentness. It SHALL NOT repeat consumer scheduling or publication.

#### Scenario: Large native forks and deterministic setup limits
- **WHEN** a native branch contains more JSONL data than one JavaScript string can hold
- **THEN** the private runtime SHALL inspect and, if necessary, rewrite that branch without converting the file to one string.
- **AND** if `fork` throws `ERR_STRING_TOO_LONG`, `ERR_BUFFER_TOO_LARGE` or `ERR_FS_FILE_TOO_LARGE` directly or in its cause chain, the executor SHALL return a setup error with `forkSizeLimit: true` and the final attempt's evidence without starting another attempt.

#### Scenario: Setup and execution fail in sequence
- **WHEN** a caller allows three attempts, lazy acquisition rejects once, the next child's native recovery ends in execution failure, and the replacement child provides a valid result
- **THEN** acquisition runs three times, two separate children are created from the same qualified inputs, and only the replacement's decision is returned.

#### Scenario: Cancellation during drain
- **WHEN** an attempt fails but authority is revoked during cleanup or runtime acquisition
- **THEN** no subsequent child, prompt or decision handoff occurs and the operation returns cancellation.

#### Scenario: An existing caller does not opt in
- **WHEN** a caller supplies an existing runtime and omits whole retries
- **THEN** its first attempt remains the only one, with the existing result and error semantics.

### Requirement: Whole retries return only the final attempt outcome
The shared entry SHALL expose one terminal result per logical call. Success SHALL identify only the winning child. Exhaustion SHALL return the last attempt's failure type and error and that attempt's verified session evidence or an honest unavailable reason. Neither a prior child's session nor the parent session SHALL substitute for unknown final evidence. Cancellation SHALL NOT turn into a reportable failure. The existing file result contract and consumer-side publication remain unchanged.

#### Scenario: Final failure happens before a fork exists
- **WHEN** an earlier failed attempt retained a native JSONL but the final attempt fails before opening a child
- **THEN** the failure contains only the final error and no-session evidence; the earlier path is not returned as evidence for it.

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
