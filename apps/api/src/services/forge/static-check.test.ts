/* R5-MANAGED: the AST static check. */
import { describe, expect, it } from "vitest";
import { LIMITS } from "@algoforge/contracts";
import { WORKED_FORGE_EXAMPLE } from "../../prompts/forge.prompt";
import { checkForgeCode, FORBIDDEN_IDENTIFIERS, staticCheckProblems, type StaticCheckCode } from "./static-check";

const codes = (code: string): StaticCheckCode[] => {
  const r = checkForgeCode(code);
  return r.ok ? [] : r.diagnostics.map((d) => d.code);
};

describe("checkForgeCode: forbidden identifiers", () => {
  it.each(FORBIDDEN_IDENTIFIERS.map((id) => [id]))("rejects %s", (id) => {
    const r = checkForgeCode(`const v = ${id};`);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.diagnostics[0].code).toBe("forbidden_identifier");
      expect(r.diagnostics[0].message).toContain(`"${id}"`);
    }
  });
  it("rejects them as calls, properties and constructors too", () => {
    expect(codes('fetch("/api/auth/me");')).toContain("forbidden_identifier");
    expect(codes("const x = obj.constructor;")).toContain("forbidden_identifier");
    expect(codes('const w = new Worker("x");')).toContain("forbidden_identifier");
    expect(codes('eval("1");')).toContain("forbidden_identifier");
  });
  it("reports the line and column of the offence", () => {
    const r = checkForgeCode('const a = 1;\nconst b = fetch("x");');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]).toMatchObject({ line: 2, column: 11 });
  });
});

describe("checkForgeCode: other constructs", () => {
  it("rejects import and export, static and dynamic", () => {
    expect(codes('import x from "y";')).toEqual(["forbidden_syntax"]);
    expect(codes("export const a = 1;")).toEqual(["forbidden_syntax"]);
    expect(codes('const m = import("x");')).toContain("forbidden_syntax");
  });
  it("rejects with", () => {
    expect(codes("with (inputs) { viz; }")).toEqual(["forbidden_syntax"]);
  });
  it("rejects strings containing constructor, also in templates", () => {
    expect(codes('const s = "constructor";')).toEqual(["forbidden_string"]);
    expect(codes('viz.say("the constructor runs");')).toEqual(["forbidden_string"]);
    expect(codes("const s = `my constructor`;")).toEqual(["forbidden_string"]);
    expect(codes('const o = {}; o["constructor"];')).toContain("forbidden_string");
  });
  it("rejects oversized and empty code", () => {
    expect(codes("//" + "a".repeat(LIMITS.forge.codeMaxChars - 1))).toEqual(["too_long"]);
    expect(checkForgeCode("//" + "a".repeat(LIMITS.forge.codeMaxChars - 2)).ok).toBe(true);
    expect(codes("   ")).toEqual(["empty"]);
    expect(codes(42 as unknown as string)).toEqual(["empty"]);
  });
  it("reports syntax errors without throwing", () => {
    const r = checkForgeCode("let = ;");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0].code).toBe("syntax");
  });
  it("cannot be used to close the wrapper and run code outside it", () => {
    expect(codes("}); evil(); (function(){")).toEqual(["shape"]);
    expect(codes("}), evil(), (function(){")).toEqual(["shape"]);
    expect(codes("})(1)(function(){")).toEqual(["shape"]);
  });
  it("caps the number of diagnostics", () => {
    const r = checkForgeCode(Array.from({ length: 50 }, () => "fetch(1);").join("\n"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics.length).toBe(20);
  });
});

describe("checkForgeCode: valid code", () => {
  it("accepts the worked example and a return", () => {
    expect(checkForgeCode(WORKED_FORGE_EXAMPLE.forgeCode).ok).toBe(true);
    expect(checkForgeCode('const a = viz.array("A", [1]); return;').ok).toBe(true);
  });
  it("is not fooled by comments, ordinary strings or similar names", () => {
    expect(checkForgeCode('// we never fetch or eval anything\n/* window, self, Proxy */\nconst a = viz.array("A", [1]);').ok).toBe(true);
    expect(checkForgeCode('viz.say("We fetch the next item");').ok).toBe(true);
    expect(checkForgeCode("const fetcher = 1, selfish = 2, windowSum = 3, evaluate = 4, prototypes = 5;").ok).toBe(true);
  });
  it("turns diagnostics into retry problems", () => {
    expect(staticCheckProblems({ ok: true })).toEqual([]);
    const r = checkForgeCode("fetch(1);");
    expect(staticCheckProblems(r)[0]).toMatch(/^ForgeCode line 1: /);
  });
});
