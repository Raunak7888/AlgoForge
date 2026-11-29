/* R4-MANAGED: runtime limits. Enforced inside the recorder itself, with the exact same runtime string. */
import { describe, expect, it } from "vitest";
import { LIMITS as COMPILER } from "../script/compile";
import { MAX_MESSAGE_LENGTH } from "../script/normalize";
import { FORGE_LIMITS } from "./limits";
import { buildOpTable } from "./op-table";
import { buildRecorderRuntimeSource } from "./recorder.runtime";
import { loadRuntime, runLocal, type VizProxy } from "./run-local";
import { expectError, expectOk } from "./test-helpers";

/* Same implementation, but with the script-size limit out of the way so the counting limits can be reached. */
const LIFTED = buildRecorderRuntimeSource({ ...FORGE_LIMITS, scriptChars: 1_000_000_000 });

describe("FORGE_LIMITS", () => {
  it("is the compiler's own limits (no contradictory definitions)", () => {
    expect(FORGE_LIMITS.operations).toBe(COMPILER.entries);
    expect(FORGE_LIMITS.steps).toBe(COMPILER.steps);
    expect(FORGE_LIMITS.operationsPerStep).toBe(COMPILER.beatsPerStep);
    expect(FORGE_LIMITS.messageChars).toBe(MAX_MESSAGE_LENGTH);
    expect(FORGE_LIMITS.instances).toBe(COMPILER.instances);
    expect(FORGE_LIMITS.scriptChars).toBe(COMPILER.chars);
  });
  it("has the documented values", () => {
    expect(FORGE_LIMITS.operations).toBe(5000);
    expect(FORGE_LIMITS.steps).toBe(2000);
    expect(FORGE_LIMITS.operationsPerStep).toBe(20);
    expect(FORGE_LIMITS.messageChars).toBe(500);
  });
});

describe("total operations", () => {
  it("allows exactly 5000 entries", () => {
    const r = expectOk(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 4999; i++) { a.update(0, i); if (i % 10 === 9) viz.step(); }`, {}, LIFTED));
    expect(r.entries.length).toBe(5000);
  });
  it("rejects more than 5000 with a ForgeLimitError message", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 5100; i++) { a.update(0, i); if (i % 10 === 9) viz.step(); }`, {}, LIFTED));
    expect(e.code).toBe("limit");
    expect(e.message).toMatch(/5000/);
  });
  it("also rejects it with the default runtime (the script-size limit may trigger first)", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 5100; i++) { a.update(0, i); if (i % 10 === 9) viz.step(); }`));
    expect(e.code).toBe("limit");
  });
  it("counts messages with the operations", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 5100; i++) { viz.say("m"); if (i % 10 === 9) viz.step(); }`, {}, LIFTED));
    expect(e.code).toBe("limit");
    expect(e.message).toMatch(/5000/);
  });
});

describe("script size", () => {
  it("stops before the script would be larger than the compiler accepts", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 4000; i++) { a.update(0, i); if (i % 10 === 9) viz.step(); }`));
    expect(e.code).toBe("limit");
    expect(e.message).toMatch(/too large/);
    expect(e.message).toMatch(/characters/);
  });
});

describe("steps", () => {
  it("allows 2000 steps", () => {
    const r = expectOk(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 2000; i++) { a.update(0, i); viz.step(); }`, {}, LIFTED));
    expect(r.stepCount).toBe(2000);
  });
  it("rejects more than 2000 steps", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 2001; i++) { a.update(0, i); viz.step(); }`, {}, LIFTED));
    expect(e.code).toBe("limit");
    expect(e.message).toMatch(/2000/);
  });
  it("collapses empty steps: no gaps and no extra steps", () => {
    const r = expectOk(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 5000; i++) viz.step(); a.update(0, 2);`, {}, LIFTED));
    expect(r.stepCount).toBe(2);
    expect(r.entries.map((e) => e.step)).toEqual([1, 2]);
  });
});

describe("operations per step", () => {
  it("allows 20 (the initialize counts as one)", () => {
    const r = expectOk(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 19; i++) a.update(0, i);`));
    expect(r.entries.length).toBe(20);
  });
  it("rejects the 21st", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 25; i++) a.update(0, i);`));
    expect(e.code).toBe("limit");
    expect(e.message).toMatch(/more than 20 operations/);
  });
  it("does not count messages", () => {
    const r = expectOk(runLocal(`const a = viz.array("A", [1]); for (let i = 0; i < 30; i++) viz.say("m" + i);`));
    expect(r.entries.length).toBe(31);
  });
});

describe("messages", () => {
  it("allows 500 characters", () => {
    expectOk(runLocal(`viz.say("x".repeat(500)); viz.array("A", [1]);`));
  });
  it("rejects 501", () => {
    const e = expectError(runLocal(`viz.say("x".repeat(501));`));
    expect(e.code).toBe("limit");
    expect(e.message).toMatch(/500/);
  });
});

describe("structures", () => {
  it("rejects more than 12", () => {
    const e = expectError(runLocal(`for (let i = 0; i < 13; i++) viz.array("S" + i, [1]);`));
    expect(e.code).toBe("limit");
    expect(e.message).toMatch(/at most 12/);
  });
});

describe("after a limit", () => {
  it("prevents every later operation, even when the error is caught, and finish() fails", () => {
    const rt = loadRuntime();
    const rec = rt.createRecorder(buildOpTable());
    const a = rec.viz.array("A", [1]) as VizProxy;
    expect(() => {
      for (let i = 0; i < 30; i++) a.update(0, i);
    }).toThrow(rt.ForgeLimitError);
    expect(() => a.update(0, 1)).toThrow(rt.ForgeLimitError);
    expect(() => rec.viz.step()).toThrow(rt.ForgeLimitError);
    expect(() => rec.viz.say("late")).toThrow(rt.ForgeLimitError);
    expect(() => rec.finish()).toThrow(rt.ForgeLimitError);
    expect(rec.failure()).toBeInstanceOf(rt.ForgeLimitError);
  });
  it("a run whose code swallows the error still fails", () => {
    const e = expectError(runLocal(`const a = viz.array("A", [1]); try { for (let i = 0; i < 100; i++) a.update(0, i); } catch (err) {} a.update(0, 1);`));
    expect(e.code).toBe("limit");
  });
  it("seals the recorder after finish(): later use from a callback fails", () => {
    const rt = loadRuntime();
    const rec = rt.createRecorder(buildOpTable());
    const a = rec.viz.array("A", [1]) as VizProxy;
    rec.finish();
    expect(() => a.update(0, 2)).toThrow(/finished/);
  });
});
