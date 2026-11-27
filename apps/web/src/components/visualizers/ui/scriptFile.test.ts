/* R2-MANAGED: script import / export helpers */
import { describe, expect, it } from "vitest";
import { LIMITS } from "@algoforge/contracts";
import { checkImportedScript, exportFileName, isJsonText } from "./scriptFile";

const SCRIPT = JSON.stringify([
    { step: 1, id: "A", ds: "array", op: "initialize", values: [3, 1, 2] },
    { step: 2, id: "A", op: "swap", indexA: 0, indexB: 1 },
]);

describe("exportFileName", () => {
    it("builds a sanitized <title>.algoforge.json", () => {
        expect(exportFileName("My / Sort: v2")).toBe("My-Sort-v2.algoforge.json");
        expect(exportFileName(null)).toBe("visualization.algoforge.json");
        expect(exportFileName("???")).toBe("visualization.algoforge.json");
        expect(exportFileName("CON")).toBe("visualization-CON.algoforge.json");
        expect(exportFileName("a".repeat(200)).length).toBeLessThanOrEqual(60 + ".algoforge.json".length);
    });
});

describe("checkImportedScript", () => {
    it("accepts a valid script (and strips a BOM)", () => {
        expect(checkImportedScript(SCRIPT)).toEqual({ ok: true, text: SCRIPT });
        expect(checkImportedScript("\uFEFF" + SCRIPT)).toEqual({ ok: true, text: SCRIPT });
    });
    it("rejects empty, oversize, non-JSON and non-object files", () => {
        for (const raw of ["", "  \n", "x".repeat(LIMITS.script.maxChars + 1), "not json", "42", "null"]) {
            expect(checkImportedScript(raw).ok, raw.slice(0, 20)).toBe(false);
        }
    });
    it("rejects scripts the compiler refuses, with the line number", () => {
        const r = checkImportedScript(JSON.stringify([{ step: 1, id: "A", ds: "nope", op: "initialize" }]));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error).toMatch(/line \d+/);
    });
    it("rejects a script without steps", () => {
        expect(checkImportedScript("[]").ok).toBe(false);
    });
});

describe("isJsonText", () => {
    it("tells JSON from text", () => {
        expect(isJsonText(SCRIPT)).toBe(true);
        expect(isJsonText("{")).toBe(false);
    });
});
