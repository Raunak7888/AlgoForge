/* R2-MANAGED: pure helpers for importing and exporting script files (used by ScriptDrawer). */
import { LIMITS } from "@algoforge/contracts";
import { compileScript } from "../script/compile";

/** UTF-8 uses at most 4 bytes per character, so a bigger file can never fit LIMITS.script.maxChars. */
export const MAX_IMPORT_BYTES = LIMITS.script.maxChars * 4;

/** "<title>.algoforge.json" with a name that is safe on every operating system. */
export function exportFileName(title: string | null | undefined): string {
    const cleaned = (title ?? "")
        .normalize("NFKD")
        .replace(/[^\w\- ]+/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .replace(/-{2,}/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60)
        .replace(/-+$/g, "");
    const base = cleaned === "" ? "visualization" : /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cleaned) ? `visualization-${cleaned}` : cleaned;
    return `${base}.algoforge.json`;
}

export type ImportCheck = { ok: true; text: string } | { ok: false; error: string };

const fail = (error: string): ImportCheck => ({ ok: false, error });

/** Validates the content of an imported file. Nothing is loaded here: the caller loads `text` only when ok. */
export function checkImportedScript(raw: string): ImportCheck {
    const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
    if (text.trim() === "") return fail("The file is empty.");
    if (text.length > LIMITS.script.maxChars) {
        return fail(`The file has ${text.length.toLocaleString("en-US")} characters; the limit is ${LIMITS.script.maxChars.toLocaleString("en-US")}.`);
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch (e) {
        return fail(`The file is not valid JSON${e instanceof Error ? `: ${e.message}` : "."}`);
    }
    if (typeof parsed !== "object" || parsed === null) {
        return fail('A script file must contain a JSON array of steps (or an object with a "script" array).');
    }
    const compiled = compileScript(text);
    if (!compiled.ok) {
        const first = compiled.diagnostics.find((d) => d.severity === "error");
        return fail(first ? `The file is not a valid script (line ${first.line}): ${first.message}` : "The file is not a valid script.");
    }
    if (compiled.frames.length === 0) return fail("The script has no steps.");
    return { ok: true, text };
}

export function isJsonText(text: string): boolean {
    try {
        JSON.parse(text);
        return true;
    } catch {
        return false;
    }
}

/** Starts a browser download of `text` as `filename`. */
export function downloadTextFile(filename: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
