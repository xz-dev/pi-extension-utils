declare const CODECS: readonly ["zstd", "gzip", "deflate", "br"];
type Codec = (typeof CODECS)[number];
/** Upload encoding applied by this helper, not the response's Content-Encoding. */
export declare function getRequestCompressionEncoding(response: Response): Codec | undefined;
/**
 * Losslessly compress buffered JSON POST uploads; actively probe unknown targets.
 * Explicit encoding refusals advance a process-local, target/auth-scoped floor. Any other
 * failed probe is judged by one uncompressed resend: if that succeeds, the target stays
 * uncompressed (gateways may block or mangle encoded bodies without saying so).
 * Probes are serialized per target; concurrent requests wait for the verdict.
 * `onProbe` is told each unverified attempt before it is sent (undefined = uncompressed resend).
 * Custom codec bridges should opt in at their final HTTP sender, not before parsing JSON.
 */
export declare function createRequestCompressionFetch(fetchImpl?: typeof globalThis.fetch, onProbe?: (encoding: Codec | undefined) => void | Promise<void>): typeof globalThis.fetch;
export {};
