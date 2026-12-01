/** Advance only after an attempt has settled and the operation still owns it. */
export async function runBoundedAttempts(options) {
    if (!Number.isSafeInteger(options.limit) || options.limit < 1) {
        throw new RangeError("Attempt limit must be a positive safe integer");
    }
    let previous;
    for (let ordinal = 1;; ordinal++) {
        if (options.cancelled())
            return options.cancel();
        const settled = await options.run(ordinal, previous);
        if (options.cancelled())
            return options.cancel(settled);
        if (ordinal === options.limit || !options.retry(settled))
            return settled;
        previous = settled;
    }
}
export function errorMessage(error) {
    try {
        return error instanceof Error ? error.message : String(error);
    }
    catch {
        return "Unknown private inquiry error.";
    }
}
export function isAbortError(error) {
    try {
        return typeof error === "object" && error !== null && error.name === "AbortError";
    }
    catch {
        return false;
    }
}
