/* R3-MANAGED: array-aware JSON extraction for the visualize output. */
import { describe, expect, it } from "vitest";
import { sanitizeJsonValue } from "./ai-output";

const parse = (s: string) => JSON.parse(sanitizeJsonValue(s)) as unknown;

describe("sanitizeJsonValue", () => {
  it("keeps a bare array of several objects whole", () => {
    expect(parse('[\n{"a":1},\n{"b":2}\n]')).toEqual([{ a: 1 }, { b: 2 }]);
  });
  it("unwraps a fenced array", () => {
    expect(parse('```json\n[{"a":1},{"b":2}]\n```')).toEqual([{ a: 1 }, { b: 2 }]);
  });
  it("drops chatter around an array", () => {
    expect(parse('Here you go: [{"a":1}] hope it helps')).toEqual([{ a: 1 }]);
  });
  it("still handles an object, even one that contains arrays", () => {
    expect(parse('{"script":[{"a":1}],"onError":"halt"}')).toEqual({ script: [{ a: 1 }], onError: "halt" });
  });
  it("returns text without JSON trimmed", () => {
    expect(sanitizeJsonValue("  nothing here ")).toBe("nothing here");
  });
});
