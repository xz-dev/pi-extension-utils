/** Read the accepted extension, not the client's compression offer. */
export declare function getWebSocketCompressionEncoding(extensions: string | undefined): "deflate" | undefined;
export declare function getWebSocketCompressionPolicy(url: string, headers: ConstructorParameters<typeof Headers>[0]): Promise<{
    perMessageDeflate: boolean | {
        clientNoContextTakeover: boolean;
        zlibDeflateOptions: {
            level: number;
        };
    };
    recordNegotiated(extensions: string): void;
}>;
