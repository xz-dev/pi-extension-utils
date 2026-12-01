/** Advance only after an attempt has settled and the operation still owns it. */
export declare function runBoundedAttempts<T>(options: {
    limit: number;
    cancelled: () => boolean;
    cancel: (settled?: T) => T;
    retry: (settled: T) => boolean;
    run: (attempt: number, previous?: T) => Promise<T>;
}): Promise<T>;
export declare function errorMessage(error: unknown): string;
export declare function isAbortError(error: unknown): boolean;
