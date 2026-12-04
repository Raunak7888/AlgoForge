/* R4-MANAGED: the host validates recorded entries on its own. */
import { describe, expect, it } from "vitest";
import { FORGE_LIMITS } from "./limits";
import { validateForgeEntries } from "./validate-entries";

const good = [
  { step: 1, id: "A", ds: "array", op: "initialize", values: [1, 2] },
  { step: 1, message: "hello" },
  { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
];
const fails = (value: unknown) => {
  const r = validateForgeEntries(value);
  expect(r.ok).toBe(false);
  return r.ok ? "" : r.message;
};

describe("validateForgeEntries", () => {
  it("accepts well-formed entries and counts steps", () => {
    const r = validateForgeEntries(good);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.stepCount).toBe(2);
  });
  it("rejects what is not a non-empty list", () => {
    fails("x");
    fails({});
    fails([]);
  });
  it("rejects malformed entries", () => {
    fails([1]);
    fails([null]);
    fails([[]]);
    fails([{ id: "A", op: "x", ds: "array" }]);
    fails([{ step: 0, id: "A", ds: "array", op: "x" }]);
    fails([{ step: 1.5, id: "A", ds: "array", op: "x" }]);
    fails([{ step: 1, id: "bad id", ds: "array", op: "x" }]);
    fails([{ step: 1, id: "A", ds: "array" }]);
    fails([{ step: 1, id: "A", ds: "", op: "x" }]);
  });
  it("rejects a structure used before it is created", () => {
    expect(fails([{ step: 1, id: "A", op: "append" }])).toMatch(/before it is created/);
  });
  it("rejects steps that go back", () => {
    fails([{ step: 2, id: "A", ds: "array", op: "append" }, { step: 1, id: "A", op: "append" }]);
  });
  it("rejects bad messages", () => {
    fails([{ step: 1, message: 5 }]);
    fails([{ step: 1, message: "x", id: "A" }]);
    fails([{ step: 1, message: "x".repeat(FORGE_LIMITS.messageChars + 1) }]);
  });
  it("rejects values that are not plain data", () => {
    fails([{ step: 1, id: "A", ds: "array", op: "update", value: Number.NaN }]);
    fails([{ step: 1, id: "A", ds: "array", op: "update", value: undefined }]);
    fails([{ step: 1, id: "A", ds: "array", op: "update", value: () => 1 }]);
    fails([{ step: 1, id: "A", ds: "array", op: "update", value: new Map() }]);
  });
  it("rejects reserved grammar keys used as arguments", () => {
    fails([{ step: 1, id: "A", ds: "array", op: "append", msg: "x" }]);
  });
  it("enforces the limits again", () => {
    const many = Array.from({ length: FORGE_LIMITS.operationsPerStep + 1 }, () => ({ step: 1, id: "A", op: "append" }));
    fails([{ step: 1, id: "A", ds: "array", op: "append" }, ...many]);
    fails(Array.from({ length: FORGE_LIMITS.instances + 1 }, (_, i) => ({ step: 1, id: `S${i}`, ds: "array", op: "append" })));
    fails(Array.from({ length: FORGE_LIMITS.steps + 1 }, (_, i) => ({ step: i + 1, id: "A", ds: "array", op: "append" })));
    fails([{ step: 1, id: "A", ds: "array", op: "update", value: "x".repeat(FORGE_LIMITS.scriptChars) }]);
  });
});
