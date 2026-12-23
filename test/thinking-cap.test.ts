import { expect, test } from "vitest";
import { capThinkingLevel, skipsThinkingCap, THINKING_LEVELS } from "../src/thinking-cap.js";

test("all cap and inheritance combinations preserve or lower effort", () => {
  for (const [rank, parent] of THINKING_LEVELS.entries()) {
    expect(capThinkingLevel(parent)).toBe(THINKING_LEVELS[Math.min(rank, 3)]);
    expect(capThinkingLevel(parent, "inherit")).toBe(parent);
    for (const [limit, cap] of THINKING_LEVELS.entries()) {
      expect(capThinkingLevel(parent, cap)).toBe(THINKING_LEVELS[Math.min(rank, limit)]);
    }
  }
  expect(capThinkingLevel("future", "low")).toBe("future");
});

test("cache exclusions and API support are independent", () => {
  const model = { provider: "Gateway", id: "gpt-5-mini", api: "other" };
  expect(skipsThinkingCap(model)).toBe(true);
  expect(skipsThinkingCap(model, [])).toBe(false);
  expect(skipsThinkingCap(model, ["GATEWAY/"])).toBe(true);
  for (const api of ["openai-responses", "anthropic-messages", "azure-openai-responses", "openai-codex-responses"]) {
    const candidate = { ...model, api };
    expect(skipsThinkingCap(candidate, [])).toBe(true);
    expect(skipsThinkingCap({ ...candidate, compat: { supportsMidConvoEffort: false } }, [])).toBe(true);
    const supported = { ...candidate, compat: { supportsMidConvoEffort: true } };
    expect(skipsThinkingCap(supported, [])).toBe(api.startsWith("azure-") || api.startsWith("openai-codex-"));
    expect(skipsThinkingCap(supported)).toBe(true);
  }
});
