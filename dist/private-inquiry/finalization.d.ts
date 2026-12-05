/** One window per logical inquiry. Only its owning child can spend the rounds. */
export declare function createInquiryFinalization(): {
    open(): {
        next: () => number | undefined;
    } | undefined;
};
export type InquiryFinalization = ReturnType<typeof createInquiryFinalization>;
