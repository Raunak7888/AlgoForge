/* R4-MANAGED: adversarial recorder cases. R12 extends the browser-level security suite later; infinite loops that never
 * touch viz cannot run in a test process and are checked manually in the browser. */
import { describe, expect, it } from "vitest";
import { runLocal } from "./run-local";
import { entry, expectError, expectOk } from "./test-helpers";

const FAILS: [name: string, code: string, expectedCode: string, message: RegExp][] = [
  ["runtime exception", `throw new Error("boom");`, "runtime", /boom/],
  ["TypeError", `const x = null; x.y;`, "runtime", /TypeError/],
  ["syntax error", `let = ;`, "runtime", /SyntaxError/],
  ["malformed input (missing field)", `viz.array("A", inputs.arr.map((x) => x));`, "runtime", /TypeError/],
  ["thrown non-error", `throw "text";`, "runtime", /text/],
  ["unknown method", `viz.array("A", [1]).nope();`, "operation", /has no operation "nope"/],
  ["NaN", `viz.array("A", [1]).update(0, NaN);`, "operation", /finite/],
  ["Infinity", `viz.array("A", [1]).update(0, Infinity);`, "operation", /finite/],
  ["function argument", `viz.array("A", [1]).update(0, () => 1);`, "operation", /function/],
  ["symbol argument", `viz.array("A", [1]).update(0, Symbol("s"));`, "operation", /symbol/],
  ["circular argument", `const o = {}; o.o = o; viz.map("M").set("k", o);`, "operation", /circular/],
  ["Map argument", `viz.map("M").set("k", new Map());`, "operation", /plain objects/],
  ["class instance", `class P {} viz.map("M").set("k", new P());`, "operation", /plain objects/],
  ["undefined inside a list", `viz.array("A", [1, undefined]);`, "operation", /undefined/],
  ["too many arguments", `viz.array("A", [1, 2]).swap(0, 1, 2);`, "operation", /at most 2/],
  ["list for value", `viz.array("A").append([1, 2]);`, "operation", /one value per call/],
  ["invalid id", `viz.array("1bad");`, "operation", /needs an id/],
  ["missing id", `viz.array();`, "operation", /needs an id/],
  ["id reused for another structure", `viz.array("A"); viz.stack("A");`, "operation", /already a array/],
  ["deep nesting", `viz.array("A", [[[[[[[[[[1]]]]]]]]]]);`, "operation", /nested deeper/],
  ["assigning to a structure", `const a = viz.array("A", [1]); a.foo = 1;`, "operation", /read-only/],
  ["assigning to viz", `viz.array = null;`, "operation", /read-only/],
  ["a promise", `return Promise.resolve();`, "runtime", /synchronously/],
  ["nothing recorded", `const a = viz.array("A");`, "empty", /did not record/],
  ["no viz use at all", `return 1;`, "empty", /did not record/],
  ["13 structures", `for (let i = 0; i < 13; i++) viz.array("S" + i, [1]);`, "limit", /at most 12/],
  ["excessive operations", `const a = viz.array("A"); for (let i = 0; i < 10000; i++) a.append(i);`, "limit", /more than 20 operations/],
  ["an endless loop that records", `const a = viz.array("A"); while (true) a.append(1);`, "limit", /more than 20 operations/],
  ["an endless loop that records and steps", `const a = viz.array("A"); while (true) { a.append(1); viz.step(); }`, "limit", /limit|large/],
  ["a caught recorder error", `const a = viz.array("A"); try { a.nope(); } catch (e) {} a.append(1);`, "operation", /has no operation/],
];

describe("adversarial ForgeCode", () => {
  it.each(FAILS)("%s", (_name, code, expectedCode, message) => {
    const e = expectError(runLocal(code));
    expect(e.code).toBe(expectedCode);
    expect(e.message).toMatch(message);
    expect(e.message.length).toBeLessThanOrEqual(500);
    expect(e.message).not.toMatch(/\bat .*:\d+:\d+/); // no stack frames
  });

  it("never reports success when something was dropped", () => {
    for (const [, code] of FAILS) expect(runLocal(code).ok).toBe(false);
  });

  it("console is silent and not the real console", () => {
    const r = expectOk(runLocal(`console.log("x"); console.error("y"); viz.array("A", [1]); return typeof console.nothing;`));
    expect(r.entries.length).toBe(1);
  });

  it("a __proto__ key in an argument is copied as plain data and pollutes nothing", () => {
    const r = expectOk(runLocal(`const o = JSON.parse('{"__proto__": {"x": 1}}'); viz.map("M", o);`));
    const data = entry(r.entries[0]).entries as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(data, "__proto__")).toBe(true);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it("recorded arguments are copies: later changes to the user's own data do not alter the entries", () => {
    const r = expectOk(runLocal(`const v = [1, 2, 3]; viz.array("A", v); v[0] = 99; v.push(4);`));
    expect(entry(r.entries[0]).values).toEqual([1, 2, 3]);
  });

  it("rejects non-text code", () => {
    const e = expectError(runLocal(42 as unknown as string));
    expect(e.code).toBe("invalid_input");
  });

  it("truncates a very long error message", () => {
    const e = expectError(runLocal(`throw new Error("x".repeat(5000));`));
    expect(e.message.length).toBeLessThanOrEqual(500);
  });
});
