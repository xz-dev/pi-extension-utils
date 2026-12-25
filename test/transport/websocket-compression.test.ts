import { once } from "node:events";
import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import WebSocket, { WebSocketServer } from "ws";
import { directionalTransportLabel, transportLabel } from "../../src/transport/transport-label.js";
import { getWebSocketCompressionEncoding, getWebSocketCompressionPolicy } from "../../src/transport/websocket-compression.js";

describe("WebSocket compression", () => {
	it("remembers a declined extension without upgrading on stale success", async () => {
		const url = "wss://compression-policy.test/v1/responses";
		const headers = { authorization: "Bearer fake-a" };
		const first = await getWebSocketCompressionPolicy(url, headers);
		expect(first.perMessageDeflate).not.toBe(false);
		expect(first.perMessageDeflate).toMatchObject({
			clientNoContextTakeover: true,
			zlibDeflateOptions: { level: 3 },
		});
		first.recordNegotiated("");
		first.recordNegotiated("permessage-deflate; client_no_context_takeover");
		expect((await getWebSocketCompressionPolicy(url, headers)).perMessageDeflate).toBe(false);
		expect((await getWebSocketCompressionPolicy(url, { authorization: "Bearer fake-b" })).perMessageDeflate).not.toBe(
			false,
		);
		expect((await getWebSocketCompressionPolicy(`${url}/other`, headers)).perMessageDeflate).not.toBe(false);
	});

	it("reads only accepted permessage-deflate extensions", () => {
		expect(getWebSocketCompressionEncoding(undefined)).toBeUndefined();
		expect(getWebSocketCompressionEncoding("")).toBeUndefined();
		expect(getWebSocketCompressionEncoding("x-permessage-deflate")).toBeUndefined();
		expect(getWebSocketCompressionEncoding("other, permessage-deflate; client_no_context_takeover")).toBe("deflate");
	});

	it("transportLabel appends only canonical names", () => {
		expect(transportLabel("WS/full", "deflate")).toBe("WS/full DEFLATE");
		expect(transportLabel("WS/continuation", "deflate")).toBe("WS/continuation DEFLATE");
		expect(transportLabel("SSE", "zstd")).toBe("SSE Zstd");
		expect(transportLabel("SSE", "gzip")).toBe("SSE gzip");
		expect(transportLabel("SSE", "br")).toBe("SSE Brotli");
		expect(transportLabel("SSE", undefined)).toBe("SSE");
		expect(transportLabel("SSE", "bogus")).toBe("SSE");
		expect(transportLabel("SSE", "constructor")).toBe("SSE");
		expect(transportLabel("SSE", "__proto__")).toBe("SSE");
		expect(transportLabel("SSE", "GZIP")).toBe("SSE");
		expect(transportLabel("SSE", "gzip; parameter")).toBe("SSE");
		expect(transportLabel("SSE", "gzip, br")).toBe("SSE");
	});

	it("directionalTransportLabel separates upload, download, and WebSocket frame evidence", () => {
		expect(directionalTransportLabel("SSE", { upload: "zstd" })).toBe("SSE ↑Zstd");
		expect(directionalTransportLabel("SSE", { download: "gzip" })).toBe("SSE ↓gzip");
		expect(directionalTransportLabel("SSE", { upload: "zstd", download: "gzip" })).toBe("SSE ↑Zstd ↓gzip");
		expect(directionalTransportLabel("WS/full", { bidirectional: "deflate" })).toBe("WS/full ⇄DEFLATE");
		expect(directionalTransportLabel("WS/continuation", {})).toBe("WS/continuation");
		expect(directionalTransportLabel("SSE", { upload: "bogus", download: "gzip" })).toBe("SSE ↓gzip");
		expect(directionalTransportLabel("SSE", { download: "gzip, br" })).toBe("SSE ↓gzip+Brotli");
	});

	it.each([true, false])("sends and labels real compressed upload frames only when negotiated: %s", async (supported) => {
		const server = createServer();
		const wss = new WebSocketServer({ server, perMessageDeflate: supported });
		const offers: Array<string | undefined> = [];
		const contentEncodings: Array<string | undefined> = [];
		const rsv1: boolean[] = [];
		server.on("upgrade", (request, socket) => {
			offers.push(request.headers["sec-websocket-extensions"]);
			contentEncodings.push(request.headers["content-encoding"]);
			// No application data can precede this connection's completed upgrade.
			socket.once("data", (chunk: Buffer) => rsv1.push((chunk[0]! & 0x40) !== 0));
		});
		await once(server.listen(0, "127.0.0.1"), "listening");
		try {
			const address = server.address();
			if (!address || typeof address !== "object") throw new Error("Missing loopback address");
			const url = `ws://127.0.0.1:${address.port}/v1/responses`;
			const headers = { authorization: "Bearer loopback-only" };
			const payload = JSON.stringify({ type: "response.create", input: "image/text exact bytes ".repeat(500) });
			for (let attempt = 0; attempt < 2; attempt++) {
				const { perMessageDeflate, recordNegotiated } = await getWebSocketCompressionPolicy(url, headers);
				const connected = once(wss, "connection");
				const client = new WebSocket(url, { headers, perMessageDeflate, handshakeTimeout: 2000 });
				try {
					const [[peer]] = await Promise.all([connected, once(client, "open")]);
					recordNegotiated(client.extensions);
					const label = transportLabel("WS/full", getWebSocketCompressionEncoding(client.extensions));
					expect(label).toBe(supported ? "WS/full DEFLATE" : "WS/full");
					expect(directionalTransportLabel("WS/full", { bidirectional: getWebSocketCompressionEncoding(client.extensions) }))
						.toBe(supported ? "WS/full ⇄DEFLATE" : "WS/full");
					const received = once(peer, "message");
					client.send(payload);
					const [body] = await received;
					expect(body.toString()).toBe(payload);
				} finally {
					if (client.readyState !== WebSocket.CLOSED) {
						const closed = once(client, "close");
						client.close();
						await closed;
					}
				}
			}
			expect(rsv1).toEqual([supported, supported]);
			expect(contentEncodings).toEqual([undefined, undefined]);
			expect(offers[0]).toContain("permessage-deflate");
			if (supported) expect(offers[1]).toContain("permessage-deflate");
			else expect(offers[1]).toBeUndefined();
		} finally {
			for (const socket of wss.clients) socket.terminate();
			await new Promise<void>((resolve) => wss.close(() => resolve()));
			await new Promise<void>((resolve) => server.close(() => resolve()));
		}
	});
});
