"use client";
/* R2-MANAGED: SavedWork. Save / update (with code and language), rename, open, delete, "save as new", unsaved-changes indicator. */
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LIMITS, type AnalysisLanguage, type Visualization } from "@algoforge/contracts";
import { endpoints } from "@/lib/api/endpoints";
import { errorMessage } from "@/lib/api/errors";
import { useAuth, useFeatureState } from "@/lib/auth";
import { dropParams, NAV_EVENT, readDashboardParams } from "@/lib/navEvents";
import { queryKeys } from "@/lib/query/keys";
import { useVisualizations } from "@/lib/query/hooks";
import { cancelScheduledForge } from "@/lib/forge/detach";
import { restoreForge } from "@/lib/forge/rerun";
import { useForge } from "@/lib/forge/store";
import { STARTER_CODE, useWorkspace } from "@/lib/workspace/store";
import { analysisIdFor } from "@/lib/workspace/analysis-actions";
import { btn, inputCls } from "../shared/styles";
import type { ScriptApi } from "./ScriptDrawer";

/** A message that is already written for people (not an API error). */
class NoteError extends Error {}

/** The editor's source code and language, or null when there is nothing worth storing (empty or over the API limit). */
function readSource(): { code: string; language: AnalysisLanguage } | null {
    const { language, codes } = useWorkspace.getState();
    const code = codes[language] ?? "";
    if (code.trim() === "" || code.length > LIMITS.code.maxChars) return null;
    return { code, language };
}

/**
 * Put the source code a visualization was saved with back in the editor. Typed work is never replaced
 * silently: the person is asked first unless the editor still holds the starter code or nothing.
 */
function restoreSource(v: Visualization): void {
    if (v.code === null || v.language === null) return;
    const lang = v.language;
    const current = useWorkspace.getState().codes[lang] ?? "";
    if (current !== v.code) {
        const untouched = current.trim() === "" || current === STARTER_CODE[lang];
        if (!untouched && !window.confirm(`Replace the ${lang} code in the editor with the source saved with "${v.title}"?`)) return;
    }
    useWorkspace.getState().setLanguage(lang);
    if (current !== v.code) useWorkspace.getState().setCode(v.code);
}

/** Save, open, rename and delete visualizations. Signed-in only; guests keep the browser copy and get a sign-in nudge. */
export function SavedWork({ api }: { api: ScriptApi }) {
    const { openLoginModal } = useAuth();
    const state = useFeatureState("savedWork", { uiReady: true });
    const ready = state === "ready";
    const qc = useQueryClient();
    const apiRef = useRef(api);
    useEffect(() => {
        apiRef.current = api;
    });

    const [open, setOpen] = useState(false);
    const current = useWorkspace((s) => s.savedVisualization);
    const setCurrent = useWorkspace((s) => s.setSavedVisualization);
    const [title, setTitle] = useState(() => useWorkspace.getState().savedVisualization?.title ?? "");
    const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
    const [opening, setOpening] = useState<string | null>(null);
    const busy = useRef(false);
    const list = useVisualizations({ enabled: ready && open });
    const rows = list.data?.pages.flatMap((p) => p.data) ?? [];

    const trimmed = title.trim();
    const unsaved = current !== null && current.script !== undefined && api.scriptText !== current.script;

    const fail = useCallback((error: unknown) => {
        setNote({ ok: false, text: error instanceof NoteError ? error.message : errorMessage(error) });
    }, []);

    const openById = useCallback(
        async (id: string) => {
            if (busy.current) return;
            busy.current = true;
            setOpening(id);
            try {
                const v = await endpoints.visualization(id);
                apiRef.current.load(v.script); // through the store: the editor and the canvas follow
                restoreSource(v);
                const stored = v.forgeCode && v.inputSpec && v.inputs ? { forgeCode: v.forgeCode, inputSpec: v.inputSpec, inputs: v.inputs, script: v.script } : null;
                useWorkspace.getState().setForge(stored, stored ? "forge" : null);
                // R6: restore the ForgeCode with its saved inputs and run it again; a script without ForgeCode stays as a plain script.
                if (stored) void restoreForge({ forgeCode: stored.forgeCode, inputSpec: stored.inputSpec, inputs: stored.inputs });
                else {
                    cancelScheduledForge();
                    useForge.getState().reset();
                }
                setCurrent({ id: v.id, title: v.title, script: v.script });
                setTitle(v.title);
                setNote({ ok: true, text: `Opened "${v.title}".` });
            } catch (error) {
                fail(error);
            } finally {
                busy.current = false;
                setOpening(null);
            }
        },
        [setCurrent, fail],
    );

    // ?viz=<id> (from search results or a link) opens that saved visualization once.
    useEffect(() => {
        if (!ready) return;
        const check = () => {
            const { viz } = readDashboardParams();
            if (!viz) return;
            dropParams(["viz"]);
            void openById(viz);
        };
        check();
        window.addEventListener(NAV_EVENT, check);
        window.addEventListener("popstate", check);
        return () => {
            window.removeEventListener(NAV_EVENT, check);
            window.removeEventListener("popstate", check);
        };
    }, [ready, openById]);

    const save = useMutation({
        mutationFn: async (asNew: boolean) => {
            const name = title.trim() || "Untitled visualization";
            if (name.length > LIMITS.title.maxChars) throw new NoteError(`The title can have at most ${LIMITS.title.maxChars} characters.`);
            const script = apiRef.current.text;
            if (script.trim() === "") throw new NoteError("Write or load a script first.");
            const source = readSource();
            // R7: the link to the source analysis is sent only while the code being saved is exactly the analyzed code.
            const analysisId = analysisIdFor(source);
            const body = { title: name, script, ...(source ?? {}), ...(analysisId ? { analysisId } : {}) };
            // R5: the ForgeCode travels with the script it produced. A script edited since then has no ForgeCode.
            const generated = useWorkspace.getState().forge;
            const forge = generated !== null && generated.script === script ? generated : null;
            if (current && !asNew) {
                const forgeFields = forge ? { forgeCode: forge.forgeCode, inputSpec: forge.inputSpec, inputs: forge.inputs } : { forgeCode: null, inputSpec: null, inputs: null };
                return endpoints.updateVisualization(current.id, { ...body, ...forgeFields });
            }
            return endpoints.createVisualization({ ...body, ...(forge ? { forgeCode: forge.forgeCode, inputSpec: forge.inputSpec, inputs: forge.inputs } : {}) });
        },
        onSuccess: (v) => {
            setCurrent({ id: v.id, title: v.title, script: v.script });
            setTitle(v.title);
            setNote({ ok: true, text: "Saved." });
            // Saving makes the saved text the current script, so the store, the canvas and the baseline agree.
            if (apiRef.current.scriptText !== v.script) apiRef.current.load(v.script);
            void qc.invalidateQueries({ queryKey: queryKeys.visualizations() });
        },
        onError: fail,
    });

    const rename = useMutation({
        mutationFn: async (name: string) => {
            if (!current) throw new NoteError("Open or save a visualization first.");
            if (name === "") throw new NoteError("Enter a title.");
            if (name.length > LIMITS.title.maxChars) throw new NoteError(`The title can have at most ${LIMITS.title.maxChars} characters.`);
            return endpoints.updateVisualization(current.id, { title: name }); // title only: the script is not saved by a rename
        },
        onSuccess: (v) => {
            const prev = useWorkspace.getState().savedVisualization;
            if (prev && prev.id === v.id) setCurrent({ ...prev, title: v.title });
            setTitle(v.title);
            setNote({ ok: true, text: "Renamed." });
            void qc.invalidateQueries({ queryKey: queryKeys.visualizations() });
        },
        onError: fail, // the saved state is only touched on success
    });

    const remove = useMutation({
        mutationFn: (id: string) => endpoints.deleteVisualization(id),
        onSuccess: (_data, id) => {
            if (useWorkspace.getState().savedVisualization?.id === id) setCurrent(null);
            setNote({ ok: true, text: "Deleted." });
            void qc.invalidateQueries({ queryKey: queryKeys.visualizations() });
        },
        onError: fail,
    });

    if (state === "needs-account") {
        return (
            <button
                type="button"
                className={btn}
                onClick={() => openLoginModal({ message: "Sign in to save your visualizations to your account. Without an account your script stays in this browser." })}
            >
                Sign in to save
            </button>
        );
    }
    if (!ready) return null;

    const canRename = current !== null && trimmed !== "" && trimmed !== current.title && trimmed.length <= LIMITS.title.maxChars && !rename.isPending;

    return (
        <>
            <label className="sr-only" htmlFor="viz-title">
                Title
            </label>
            <input id="viz-title" className={`${inputCls} h-8 w-44 py-0`} placeholder="Title" value={title} maxLength={LIMITS.title.maxChars} onChange={(e) => setTitle(e.target.value)} />
            {current && (
                <button type="button" className={btn} disabled={!canRename} onClick={() => rename.mutate(trimmed)} title="Rename the saved visualization">
                    {rename.isPending ? "Renaming..." : "Rename"}
                </button>
            )}
            <button type="button" className={btn} disabled={save.isPending} onClick={() => save.mutate(false)}>
                {save.isPending ? "Saving..." : current ? "Save" : "Save to account"}
            </button>
            {current && (
                <button type="button" className={btn} disabled={save.isPending} onClick={() => save.mutate(true)}>
                    Save as new
                </button>
            )}
            <button type="button" className={btn} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                My work {open ? "\u25be" : "\u25b8"}
            </button>
            {unsaved && (
                <span role="status" data-unsaved className="text-xs text-amber-500">
                    {"\u25cf"} Unsaved changes
                </span>
            )}
            {note && (
                <span role="status" className={`text-xs ${note.ok ? "text-muted-foreground" : "text-destructive"}`}>
                    {note.text}
                </span>
            )}
            {open && (
                <div className="basis-full rounded-xl border border-primary-foreground/10 p-2">
                    {list.isPending ? (
                        <p className="p-2 text-xs text-muted-foreground">Loading...</p>
                    ) : rows.length === 0 ? (
                        <p className="p-2 text-xs text-muted-foreground">Nothing saved yet.</p>
                    ) : (
                        <ul className="flex max-h-48 flex-col overflow-y-auto">
                            {rows.map((r) => (
                                <li key={r.id} className="flex items-center gap-2 border-b border-primary-foreground/10 py-1.5 text-xs last:border-0">
                                    <span className="min-w-0 flex-1 truncate">
                                        {r.title} <span className="text-muted-foreground">{"\u00b7"} {r.stepCount} steps</span>
                                    </span>
                                    <button type="button" className={`${btn} h-6 px-2 text-xs`} disabled={opening !== null} onClick={() => void openById(r.id)}>
                                        {opening === r.id ? "Opening..." : "Open"}
                                    </button>
                                    <button
                                        type="button"
                                        className={`${btn} h-6 px-2 text-xs`}
                                        disabled={remove.isPending}
                                        onClick={() => {
                                            if (window.confirm(`Delete "${r.title}"? This cannot be undone.`)) remove.mutate(r.id);
                                        }}
                                    >
                                        Delete
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                    {list.hasNextPage && (
                        <button type="button" className={`${btn} mt-2 h-6 px-2 text-xs`} onClick={() => void list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                            Load more
                        </button>
                    )}
                </div>
            )}
        </>
    );
}
