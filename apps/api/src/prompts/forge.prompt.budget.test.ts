/* forge-v3: the step budget. Both worked examples must stay inside it, also for the LARGEST input their own
 * specification allows (a visitor can type anything the specification accepts), and the prompt must state the rules. */
import { describe, expect, it } from "vitest";
import { GenerateForgeOutputSchema, validateForgeInputs } from "@algoforge/contracts";
import { analyzeScript, FORGE_LIMITS, scriptFromEntries, type ForgeEntry } from "@algoforge/visualizer-core";
import { runLocal } from "@algoforge/visualizer-core/src/forge/run-local";
import { checkForgeCode } from "../services/forge/static-check";
import { FORGE_PROMPT_VERSION, WORKED_FORGE_EXAMPLES, buildForgeMessages } from "./forge.prompt";

const BUDGET = 12;

type Example = (typeof WORKED_FORGE_EXAMPLES)[number];

function opsPerStep(entries: readonly ForgeEntry[]): number[] {
  const counts = new Map<number, number>();
  for (const e of entries) if ("op" in e) counts.set(e.step, (counts.get(e.step) ?? 0) + 1);
  return [...counts.values()];
}

/** Largest inputs the specification allows: descending, ascending, mixed and all equal. */
function largestInputs(example: Example): Record<string, unknown>[] {
  const field = example.inputSpec[0];
  if (!field || field.kind !== "intArray") throw new Error("These examples take one intArray field.");
  const n = field.maxLength;
  const lists = [
    Array.from({ length: n }, (_, i) => n - i),
    Array.from({ length: n }, (_, i) => i + 1),
    [5, 3, 8, 1, 2, 7, 4, 6].slice(0, n),
    Array.from({ length: n }, () => 4),
  ];
  return lists.map((arr) => ({ [field.name]: arr }));
}

describe("forge prompt: step budget", () => {
  it("is version forge-v3", () => {
    expect(FORGE_PROMPT_VERSION).toBe("forge-v3");
  });

  it("states the budget, the hard wall and the largest-input rule", () => {
    const text = buildForgeMessages({ code: "x", language: "javascript", nonce: "n1" })[0].content;
    expect(text).toContain("STEP BUDGET");
    expect(text).toContain(`more than ${FORGE_LIMITS.operationsPerStep} operations`);
    expect(text).toMatch(/LARGEST input/);
    expect(text).toMatch(/viz\.step\(\) inside the (loop|body)/);
    expect(text).toContain("Keep maxLength at 8 or less");
  });

  describe.each(WORKED_FORGE_EXAMPLES.map((example, i) => [i + 1, example] as const))("worked example %i", (_n, example) => {
    it("is a valid answer: schema, static check and inputs", () => {
      expect(GenerateForgeOutputSchema.safeParse(example).success).toBe(true);
      expect(checkForgeCode(example.forgeCode).ok).toBe(true);
      expect(validateForgeInputs(example.inputSpec, example.inputs).ok).toBe(true);
    });

    it("runs on its default inputs with about 60 steps or fewer and no step above the budget", () => {
      const run = runLocal(example.forgeCode, example.inputs);
      expect(run.ok).toBe(true);
      if (!run.ok) return;
      expect(run.stepCount).toBeLessThanOrEqual(60);
      expect(Math.max(...opsPerStep(run.entries))).toBeLessThanOrEqual(BUDGET);
      const analysis = analyzeScript(scriptFromEntries(run.entries));
      expect(analysis.ok).toBe(true);
      expect(analysis.rejectedOps).toBe(0);
    });

    it("stays inside the budget for the largest inputs its specification allows", () => {
      for (const inputs of largestInputs(example)) {
        expect(validateForgeInputs(example.inputSpec, inputs).ok).toBe(true);
        const run = runLocal(example.forgeCode, inputs);
        expect(run.ok, JSON.stringify(inputs)).toBe(true);
        if (!run.ok) continue;
        expect(Math.max(...opsPerStep(run.entries)), JSON.stringify(inputs)).toBeLessThanOrEqual(BUDGET);
        const analysis = analyzeScript(scriptFromEntries(run.entries));
        expect(analysis.ok, JSON.stringify(inputs)).toBe(true);
        expect(analysis.rejectedOps, JSON.stringify(inputs)).toBe(0);
      }
    });
  });
});
