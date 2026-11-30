"use client";
/* R2-MANAGED: ScriptDrawer. The visualizer store owns the script text (scriptText); this component only keeps local editing state. */
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ComponentType, type ReactNode } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import { markScriptEdited } from "@/lib/forge/detach";
import { cn } from "@/lib/utils";
import { useWorkspace } from "@/lib/workspace/store";
import type { Diagnostic } from "../core/types";
import { visualizer } from "../engine/instance";
import type { VisualizerStore } from "../engine/store";
import { compileScript } from "../script/compile";
import { applyFix } from "../script/fixes";
import { countBySeverity } from "../script/markers";
import { btn, btnPrimary } from "../shared/styles";
import { ExamplesMenu } from "./ExamplesMenu";
import type { EditorHandle, ScriptEditorProps } from "./ScriptEditor";
import { checkImportedScript, downloadTextFile, exportFileName, isJsonText, MAX_IMPORT_BYTES } from "./scriptFile";

export interface ScriptApi {
    /** The text in the editor right now (can be ahead of the store while the person types). */
    text: string;
    /** The script the store holds: what the canvas shows and what was last run or loaded. */
    scriptText: string;
    /** Load a script through the store (the single source of truth). The editor follows. */
    load: (text: string) => void;
}

interface Props {
    /** Extra controls rendered in the header, for example saved work. */
    extras?: (api: ScriptApi) => ReactNode;
    /** Pass LazyScriptEditor in the app. Tests pass a plain textarea. */
    editor: ComponentType<ScriptEditorProps>;
    store?: StoreApi<VisualizerStore>;
    dark?: boolean;
    defaultOpen?: boolean;
    /** Used for the name of exported files (the saved visualization's title). */
    title?: string | null;
}

const LINT_MS = 300;
const dot: Record<Diagnostic["severity"], string> = { error: "bg-destructive", warning: "bg-amber-500", info: "bg-sky-500" };

/**
 * Script drawer: a JSON editor with problems, quick fixes, examples, import / export and Run.
 * Typing only lints (the canvas does not rebuild); Run (button or Ctrl/Cmd+Enter) loads the text through
 * store.loadScriptText. Whenever the store's script changes from outside (open, example, import, Visualize)
 * the editor text follows it.
 */
export function ScriptDrawer({ editor: Editor, store = visualizer, dark = true, defaultOpen = false, extras, title }: Props) {
    const scriptText = useStore(store, (s) => s.scriptText);
    const [open, setOpen] = useState(defaultOpen);
    const [text, setText] = useState(scriptText);
    const [syncedWith, setSyncedWith] = useState(scriptText);
    const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
    const [ran, setRan] = useState<{ script: string; ok: boolean; steps: number } | null>(null);
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
    const textRef = useRef(text);
    useEffect(() => {
        textRef.current = text;
    }, [text]);
    const handle = useRef<EditorHandle | null>(null);
    const fileRef = useRef<HTMLInputElement | null>(null);
    const onReady = useCallback((h: EditorHandle) => {
        handle.current = h;
    }, []);

    // The store changed from outside (or after our own Run): take its text. Only a change of the store's
    // script triggers this, so unrelated renders never overwrite what the person is typing.
    if (syncedWith !== scriptText) {
        setSyncedWith(scriptText);
        setText(scriptText);
    }

    /** Load text through the store. An empty editor never replaces (or erases) the current script. */
    const apply = useCallback(
        (t: string) => {
            if (t.trim() === "") {
                setDiagnostics(compileScript(t).diagnostics);
                return;
            }
            const previous = store.getState().scriptText;
            const c = store.getState().loadScriptText(t);
            // R6: a script that did not come from the ForgeCode detaches the inputs ("Manual script").
            if (t !== previous && t !== useWorkspace.getState().forge?.script) markScriptEdited();
            setText(t);
            setDiagnostics(c.diagnostics);
            setRan({ script: t, ok: c.ok, steps: c.frames.length });
        },
        [store],
    );
    const run = useCallback(() => apply(textRef.current), [apply]);

    // Live validation only lints; it never rebuilds the canvas.
    useEffect(() => {
        const id = setTimeout(() => setDiagnostics(text.trim() === "" ? [] : compileScript(text).diagnostics), LINT_MS);
        return () => clearTimeout(id);
    }, [text]);

    // Ctrl/Cmd+Enter outside the editor (inside it, the editor's own command handles it).
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
            if ((e.target as HTMLElement | null)?.closest?.(".monaco-editor")) return;
            e.preventDefault();
            run();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open, run]);

    const fix = (d: Diagnostic) => {
        const next = applyFix(textRef.current, d);
        if (next !== null) setText(next);
    };

    const exportScript = () => {
        // Export what the canvas shows: pending edits are run first so the file is never a stale copy.
        if (text.trim() !== "" && text !== store.getState().scriptText) apply(text);
        const current = store.getState().scriptText;
        if (current.trim() === "") {
            setNotice({ ok: false, text: "There is no script to export yet." });
            return;
        }
        if (!isJsonText(current)) {
            setNotice({ ok: false, text: "The script is not valid JSON yet, so it cannot be exported. Fix the problems and press Run." });
            return;
        }
        const name = exportFileName(title);
        downloadTextFile(name, current);
        setNotice({ ok: true, text: `Exported ${name}.` });
    };

    const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
        const input = e.currentTarget;
        const file = input.files?.[0];
        input.value = ""; // the same file can be chosen again
        if (!file) return;
        if (file.size > MAX_IMPORT_BYTES) {
            setNotice({ ok: false, text: `${file.name} is too large to be a script.` });
            return;
        }
        let raw: string;
        try {
            raw = await file.text();
        } catch {
            setNotice({ ok: false, text: `${file.name} could not be read.` });
            return;
        }
        const check = checkImportedScript(raw);
        if (!check.ok) {
            setNotice({ ok: false, text: check.error }); // the current script stays untouched
            return;
        }
        apply(check.text);
        setNotice({ ok: true, text: `Imported ${file.name}.` });
    };

    const api: ScriptApi = { text, scriptText, load: apply };
    const shownRan = ran !== null && ran.script === scriptText ? ran : null;
    const pendingEdit = text.trim() !== "" && text !== scriptText;
    const { errors, warnings } = countBySeverity(diagnostics);

    return (
        <section aria-label="Script" className="flex flex-col gap-3 rounded-2xl border border-primary-foreground/10 bg-card/50 p-3">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={cn(btn, "font-semibold")} aria-expanded={open} aria-controls="script-body" onClick={() => setOpen((o) => !o)}>
                    Script {open ? "\u25be" : "\u25b8"}
                </button>
                <button type="button" className={btnPrimary} onClick={run} aria-keyshortcuts="Control+Enter Meta+Enter" title="Run (Ctrl/Cmd+Enter)">
                    Run
                </button>
                <ExamplesMenu api={api} />
                <button type="button" className={btn} onClick={() => fileRef.current?.click()} title="Load a script from a .json file">
                    Import
                </button>
                <input ref={fileRef} type="file" accept=".json" className="hidden" aria-label="Import script file" onChange={(e) => void importFile(e)} />
                <button type="button" className={btn} onClick={exportScript} disabled={text.trim() === "" && scriptText.trim() === ""} title="Download the script as a .algoforge.json file">
                    Export
                </button>
                {extras?.(api)}
                {pendingEdit && (
                    <span data-script-dirty className="text-xs text-muted-foreground">
                        Edited, press Run
                    </span>
                )}
                <span
                    role="status"
                    aria-live="polite"
                    data-script-status
                    className={cn("ml-auto text-xs", errors > 0 || (shownRan && !shownRan.ok) ? "text-destructive" : "text-muted-foreground")}
                >
                    {errors > 0 ? `${errors} error${errors === 1 ? "" : "s"}` : shownRan?.ok ? `Ready \u00b7 ${shownRan.steps} step${shownRan.steps === 1 ? "" : "s"}` : ""}
                    {warnings > 0 ? `${errors > 0 ? " \u00b7 " : ""}${warnings} warning${warnings === 1 ? "" : "s"}` : ""}
                </span>
            </div>

            {notice && (
                <p role={notice.ok ? "status" : "alert"} className={cn("text-xs", notice.ok ? "text-muted-foreground" : "text-destructive")}>
                    {notice.text}
                </p>
            )}

            {open && (
                <div id="script-body" className="flex flex-col gap-3">
                    <div className="h-72 overflow-hidden rounded-xl border border-primary-foreground/10">
                        <Editor value={text} onChange={setText} onRun={run} diagnostics={diagnostics} dark={dark} onReady={onReady} />
                    </div>

                    <div aria-label="Problems" className="flex flex-col gap-1">
                        <h3 className="text-xs font-semibold">Problems {diagnostics.length > 0 ? `(${diagnostics.length})` : ""}</h3>
                        {diagnostics.length === 0 ? (
                            <p className="text-xs text-muted-foreground">No problems.</p>
                        ) : (
                            <ul className="flex max-h-40 flex-col overflow-y-auto">
                                {diagnostics.map((d, i) => (
                                    <li key={i} data-problem={d.severity} className="flex items-start gap-2 border-b border-primary-foreground/10 py-1.5 text-xs last:border-0">
                                        <span aria-label={d.severity} className={cn("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", dot[d.severity])} />
                                        <button type="button" className="min-w-0 flex-1 text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-primary-foreground/20" onClick={() => handle.current?.reveal(d.line, d.column)}>
                                            <span className="font-mono text-muted-foreground">
                                                {d.line}:{d.column}
                                            </span>{" "}
                                            {d.message}
                                        </button>
                                        {d.fix && (
                                            <button type="button" className={cn(btn, "h-6 shrink-0 px-2 text-xs")} onClick={() => fix(d)}>
                                                {d.fix.label}
                                            </button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}
