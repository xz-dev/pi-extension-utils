export const THINKING_LEVELS = Object.freeze([
  "off", "minimal", "low", "medium", "high", "xhigh", "max",
] as const);
export type DecisionThinkingCap = "inherit" | (typeof THINKING_LEVELS)[number];
export const DEFAULT_DECISION_THINKING_CAP = "medium";
export const DEFAULT_DECISION_THINKING_CAP_EXCLUDE: readonly string[] = Object.freeze([
  "claude-3", "claude-opus-4", "claude-sonnet-4", "claude-haiku-4", "gpt-5", "/o1", "/o3", "/o4-",
]);

export interface ThinkingCapModel {
  readonly provider: string;
  readonly id: string;
  readonly api: string;
  readonly compat?: unknown;
}

/** Never raise the parent's effort. Keep unknown levels for forward compatibility. */
export function capThinkingLevel<T extends string>(parent: T, cap: DecisionThinkingCap = DEFAULT_DECISION_THINKING_CAP) {
  if (cap === "inherit") return parent;
  const rank = (THINKING_LEVELS as readonly string[]).indexOf(parent);
  return rank > THINKING_LEVELS.indexOf(cap) ? cap : parent;
}

/** Changing request-level effort can invalidate the cached conversation prefix. */
export function skipsThinkingCap(model: ThinkingCapModel, exclude = DEFAULT_DECISION_THINKING_CAP_EXCLUDE): boolean {
  const name = `${model.provider}/${model.id}`.toLowerCase();
  if (exclude.some(entry => name.includes(entry.toLowerCase()))) return true;
  switch (model.api) {
    case "azure-openai-responses":
    case "openai-codex-responses": return true;
    case "anthropic-messages":
    case "openai-responses":
      return !(model.compat && typeof model.compat === "object" && "supportsMidConvoEffort" in model.compat &&
        model.compat.supportsMidConvoEffort === true);
    default: return false;
  }
}
