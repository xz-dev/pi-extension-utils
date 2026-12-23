export declare const THINKING_LEVELS: readonly ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
export type DecisionThinkingCap = "inherit" | (typeof THINKING_LEVELS)[number];
export declare const DEFAULT_DECISION_THINKING_CAP = "medium";
export declare const DEFAULT_DECISION_THINKING_CAP_EXCLUDE: readonly string[];
export interface ThinkingCapModel {
    readonly provider: string;
    readonly id: string;
    readonly api: string;
    readonly compat?: unknown;
}
/** Never raise the parent's effort. Keep unknown levels for forward compatibility. */
export declare function capThinkingLevel<T extends string>(parent: T, cap?: DecisionThinkingCap): "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max" | T;
/** Changing request-level effort can invalidate the cached conversation prefix. */
export declare function skipsThinkingCap(model: ThinkingCapModel, exclude?: readonly string[]): boolean;
