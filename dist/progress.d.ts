export type RequestPhase = "request" | "connecting" | "waiting" | "waiting output" | "response";
export type RequestPhaseObserver = (phase: RequestPhase, transport?: string) => void;
export declare function formatRequestPhase(phase: RequestPhase, transport?: string): string;
/** One tracker per logical request. A new attempt starts with request or connecting. */
export declare function createRequestProgress(notify?: RequestPhaseObserver, signal?: AbortSignal): {
    report: (next: RequestPhase, label?: string) => void;
    observeOutput: (event: {
        type: string;
        delta?: string;
        content?: string;
    }) => void;
};
/** Wrap the final HTTP sender inside compression. Dispatch does not imply server receipt. */
export declare function observeRequestDispatch(send: typeof globalThis.fetch, onDispatch?: (encoding: string | undefined) => void): typeof globalThis.fetch;
