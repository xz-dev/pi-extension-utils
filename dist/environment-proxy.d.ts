import type { Agent as HttpAgent } from "node:http";
type ProxyEnv = Readonly<Record<string, string | undefined>>;
export declare function resolveEnvironmentProxy(target: string | URL, env?: ProxyEnv): string | undefined;
export declare function createWebSocketProxyAgent(proxy: string | undefined, proxyCa?: string): HttpAgent | undefined;
export declare function validateFixedProxyUrl(value: unknown): string;
export declare function createEnvironmentProxyFetch(fetchImpl?: typeof globalThis.fetch, env?: ProxyEnv, fixedProxy?: string, proxyCa?: string): typeof globalThis.fetch;
export {};
