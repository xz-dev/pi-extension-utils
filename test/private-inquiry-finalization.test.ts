import { describe, expect, it } from "vitest";
import { createInquiryFinalization } from "../src/private-inquiry/finalization.js";
import { runBoundedAttempts } from "../src/private-inquiry/attempts.js";

async function settle(successOn: number | undefined, early = false) {
	const finalization = createInquiryFinalization();
	const requests: [number, number][] = [];
	const result = await runBoundedAttempts({
		limit: 2,
		cancelled: () => false,
		cancel: () => false,
		retry: (valid) => !valid,
		async run(attempt) {
			if (early) return true;
			const window = finalization.open();
			for (let round = window?.next(); round !== undefined; round = window?.next()) {
				requests.push([attempt, round]);
				if (successOn === round) return true;
			}
			return false;
		},
	});
	return { result, requests };
}

describe("logical inquiry finalization allowance", () => {
	it("opens no window on early submission", async () => {
		expect(await settle(undefined, true)).toEqual({ result: true, requests: [] });
	});

	it.each([1, 5])("can settle on round %s without replacing the child", async (round) => {
		expect(await settle(round)).toEqual({
			result: true,
			requests: Array.from({ length: round }, (_, i) => [1, i + 1]),
		});
	});

	it("stops after five rounds and a replacement cannot open another window", async () => {
		expect(await settle(undefined)).toEqual({
			result: false,
			requests: [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5]],
		});
	});
});
