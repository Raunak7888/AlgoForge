/* R6-MANAGED: the optional `previous` on the generate-forge request. */
import { describe, expect, it } from "vitest";
import { FORGE_ERROR_MAX_CHARS, GenerateForgeRequestSchema } from "./forge";
import { LIMITS } from "./limits";

const base = { code: "let a = 1;", language: "javascript" as const };
const ok = (previous: unknown) => GenerateForgeRequestSchema.safeParse({ ...base, previous }).success;

describe("GenerateForgeRequest previous", () => {
  it("is optional", () => {
    expect(GenerateForgeRequestSchema.safeParse(base).success).toBe(true);
  });
  it("accepts the failed code and its error", () => {
    expect(ok({ forgeCode: 'viz.array("A", inputs.arr);', error: "TypeError: boom" })).toBe(true);
  });
  it("enforces sensible lengths and both parts", () => {
    expect(ok({ forgeCode: "", error: "x" })).toBe(false);
    expect(ok({ forgeCode: "x", error: "" })).toBe(false);
    expect(ok({ forgeCode: "x".repeat(LIMITS.forge.codeMaxChars + 1), error: "x" })).toBe(false);
    expect(ok({ forgeCode: "x", error: "x".repeat(FORGE_ERROR_MAX_CHARS + 1) })).toBe(false);
    expect(ok({ forgeCode: "x" })).toBe(false);
  });
});
