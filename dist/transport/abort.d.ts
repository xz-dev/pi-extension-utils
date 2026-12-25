/** Stop waiting on abort, while still observing any later rejection. */
export declare function raceWithAbortSignal<T>(operation: Promise<T>, signal: AbortSignal): Promise<T>;
