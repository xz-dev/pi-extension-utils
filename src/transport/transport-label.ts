const ENCODING_LABELS: Record<string, string> = {
	zstd: "Zstd",
	gzip: "gzip",
	deflate: "DEFLATE",
	br: "Brotli",
};

function canonicalEncoding(encoding: string | undefined): string | undefined {
	if (!encoding) return undefined;
	const labels: string[] = [];
	for (const part of encoding.split(",")) {
		const normalized = (part.trim().split(";", 1)[0] ?? "").toLowerCase();
		if (!Object.hasOwn(ENCODING_LABELS, normalized)) return undefined;
		const label = ENCODING_LABELS[normalized]!;
		if (!labels.includes(label)) labels.push(label);
	}
	return labels.length ? labels.join("+") : undefined;
}

/** Append the standard algorithm name only for an exact known upload encoding token. */
export function transportLabel(label: string, encoding: string | undefined): string {
	return encoding && Object.hasOwn(ENCODING_LABELS, encoding)
		? `${label} ${ENCODING_LABELS[encoding]!}`
		: label;
}

/**
 * Append direction-specific compression evidence. Upload is request-body
 * compression, download is the response Content-Encoding, and bidirectional is
 * a negotiated WebSocket frame extension.
 */
export function directionalTransportLabel(
	label: string,
	encodings: { upload?: string; download?: string; bidirectional?: string },
): string {
	let result = label;
	const upload = canonicalEncoding(encodings.upload);
	const download = canonicalEncoding(encodings.download);
	const bidirectional = canonicalEncoding(encodings.bidirectional);
	if (upload) result += ` ↑${upload}`;
	if (download) result += ` ↓${download}`;
	if (bidirectional) result += ` ⇄${bidirectional}`;
	return result;
}
