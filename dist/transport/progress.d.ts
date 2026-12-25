export type RequestPhase = "request" | "connecting" | "waiting" | "waiting output" | "response";
export type RequestPhaseObserver = (phase: RequestPhase, transport?: string) => void;
export declare function formatRequestPhase(phase: RequestPhase, transport?: string): string;
type OutputEvent = {
    type: string;
    delta?: string;
    content?: string;
    contentIndex?: number;
    partial?: {
        content: readonly {
            type: string;
            text?: string;
            thinking?: string;
        }[];
    };
};
/** One tracker per logical request. A new attempt starts with request or connecting. */
export declare function createRequestProgress(notify?: RequestPhaseObserver, signal?: AbortSignal): {
    report: (next: RequestPhase, label?: string) => void;
    setTransport: (label: string | undefined) => void;
    observeOutput: (event: OutputEvent) => void;
};
/** Wrap the final HTTP sender inside compression. Dispatch does not imply server receipt. */
export declare function observeRequestDispatch(send: typeof globalThis.fetch, onDispatch?: (encoding: string | undefined) => void): typeof globalThis.fetch;
export {};
