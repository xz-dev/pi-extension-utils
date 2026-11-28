## ADDED Requirements

### Requirement: Consumers opt in to bounded whole-inquiry retries
The private inquiry entry SHALL run one whole attempt by default. A consumer MAY opt into a larger bounded attempt count and supply lazy runtime acquisition inside the attempt boundary. In opted-in mode, runtime acquisition failure, typed execution failure, exhausted result correction and unexpected inquiry throws before result handoff SHALL qualify for the next attempt without matching error text. The next attempt SHALL start immediately after the previous attempt drains or its work is quarantined and its transient files are cleaned. It SHALL use the same captured parent, anchor, provider/model/thinking, and consumer input, with a new child and private result location if execution reaches those stages. The shared executor SHALL stop on an accepted decision, abort, typed cancellation or lost currentness. It SHALL NOT repeat consumer scheduling or publication.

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

## MODIFIED Requirements

### Requirement: Each owned session inherits a complete effective fork
Each whole attempt that reaches fork SHALL create a distinct private child from the consumer-qualified parent session and active source branch. The child SHALL inherit the parent's selected provider/model/thinking and full effective conversation, system state and declarations under native compaction, exclusions and compatibility rules. Consumer legacy-context projection SHALL remain possible without substituting a suffix or fresh conversation. Instructions and supplements SHALL follow inherited context. Unavailable full-fork state SHALL produce a typed setup failure for that attempt, never an alternate model or silent fresh/pruned fallback. Declarations SHALL NOT grant execution permission. No byte-identical provider payload or cache-hit guarantee is implied.

#### Scenario: Parent uses a non-default model after compaction
- **WHEN** a qualified parent uses a non-default model and retained native summary
- **THEN** its distinct child uses that selected model/thinking and eligible summary/active ancestry without sibling or excluded material

#### Scenario: A full fork cannot be constructed
- **WHEN** required source or compatible system state is unavailable
- **THEN** the attempt fails without inventing a result or consuming a format attempt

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
