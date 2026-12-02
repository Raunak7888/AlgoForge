/* R8-MANAGED */
import { describe, expect, it } from "vitest";
import { CONTEXT_WARNING_PERCENT, contextPercent, formatTokenCount } from "./usage";

describe("context usage helpers", () => {
  it("rounds down so 80% means at least 80%", () => {
    expect(CONTEXT_WARNING_PERCENT).toBe(80);
    expect(contextPercent(160_000, 200_000)).toBe(80);
    expect(contextPercent(159_999, 200_000)).toBe(79);
    expect(contextPercent(0, 200_000)).toBe(0);
    expect(contextPercent(250_000, 200_000)).toBe(100);
  });
  it("returns null for missing or invalid data", () => {
    for (const [u, l] of [[undefined, 100], [10, undefined], [null, null], [10, 0], [-1, 100], [Number.NaN, 100]] as const) expect(contextPercent(u as never, l as never)).toBeNull();
  });
  it("formats token counts compactly", () => {
    expect(formatTokenCount(950)).toBe("950");
    expect(formatTokenCount(1500)).toBe("1.5k");
    expect(formatTokenCount(200_000)).toBe("200k");
  });
});
