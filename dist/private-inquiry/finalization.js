const FINALIZATION_ROUND_LIMIT = 5;
/** One window per logical inquiry. Only its owning child can spend the rounds. */
export function createInquiryFinalization() {
    let opened = false;
    return {
        open() {
            if (opened)
                return undefined;
            opened = true;
            let rounds = 0;
            return {
                next: () => rounds < FINALIZATION_ROUND_LIMIT ? ++rounds : undefined,
            };
        },
    };
}
