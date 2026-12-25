/** Append the standard algorithm name only for an exact known upload encoding token. */
export declare function transportLabel(label: string, encoding: string | undefined): string;
/**
 * Append direction-specific compression evidence. Upload is request-body
 * compression, download is the response Content-Encoding, and bidirectional is
 * a negotiated WebSocket frame extension.
 */
export declare function directionalTransportLabel(label: string, encodings: {
    upload?: string;
    download?: string;
    bidirectional?: string;
}): string;
