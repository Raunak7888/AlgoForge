/* R3-MANAGED: every catalog script compiles and plays with no rejected operation. Uses the real CATALOG_SCRIPTS. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "../analyze";
import { CATALOG_SCRIPTS } from "./index";

const entries = Object.entries(CATALOG_SCRIPTS);

describe("catalog scripts (golden)", () => {
  it("has scripts", () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it.each(entries)("%s compiles and plays with no rejected operation", (slug, text) => {
    const analysis = analyzeScript(text);
    const problems = analysis.diagnostics.filter((d) => d.severity !== "info").map((d) => `${d.line}:${d.column} ${d.message}`);
    expect(analysis.ok, `${slug}: ${problems.join(" | ")}`).toBe(true);
    expect(analysis.rejectedOps, `${slug}: ${problems.join(" | ")}`).toBe(0);
  });

  it.each(entries)("%s: narration matches the steps that really happen", (slug, text) => {
    const list = JSON.parse(text) as { step: number; op?: string; message?: string }[];
    const steps = [...new Set(list.map((e) => e.step))].sort((a, b) => a - b);
    steps.forEach((s, i) => expect(s, `${slug}: steps are numbered 1, 2, 3, ... without gaps`).toBe(i + 1));
    expect(analyzeScript(text).stepCount, `${slug}: step count`).toBe(steps.length);
    for (const m of list.filter((e) => e.message !== undefined)) {
      expect(
        list.some((e) => e.step === m.step && e.op !== undefined),
        `${slug}: step ${m.step} has narration but no operation`,
      ).toBe(true);
    }
  });
});
