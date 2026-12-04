"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { StoreApi } from "zustand/vanilla";
import { checkRunnableCode, type AnalysisLanguage, type ForgeInputSpec, type GenerateForgeResponse } from "@algoforge/contracts";
import { scriptFromEntries } from "@algoforge/visualizer-core";
import { cancelScheduledForge } from "@/lib/forge/detach";
import { runForge } from "@/lib/forge/sandbox";
import { useForge } from "@/lib/forge/store";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { useAuth } from "@/lib/auth";
import { useWorkspace, type ForgeMetadata } from "@/lib/workspace/store";
import type { VisualizerStore } from "../../components/visualizers/engine";
import { visualizer } from "../../components/visualizers/engine/instance";
import { compileScript } from "../../components/visualizers/script";
import { countRejected, rejectedMessage } from "./rejected";

export class VisualizeError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "VisualizeError";
    }
}

function describe(error: unknown): string {
    if (error instanceof ApiError) {
        if (error.status === 401) return "Your session has expired. Please sign in again.";
        if (error.status === 404) return "The visualization service was not found. Make sure the API is running and up to date.";
    }
    return errorMessage(error);
}

function readEditor() {
    const { language, codes } = useWorkspace.getState();
    return { code: codes[language] ?? "", language };
}

/** The code and language a visualization is made from: the editor's, or the analyzed code of an analysis report. */
export interface VisualizeSource {
    code: string;
    language: AnalysisLanguage;
}

/** What the service returned: the script text and how many of its operations the compiler rejected. */
export interface GeneratedVisualization {
    script: string;
    warnings: number;
}

/** Asks the API to turn code into a visualizer script (JSON text) and reports how many operations were rejected. */
export async function requestVisualization(code: string, language: "javascript" | "python", signal?: AbortSignal): Promise<GeneratedVisualization> {
    try {
        const res = await endpoints.generateVisualization({ code, language }, signal);
        if (!res.script || res.script.trim() === "") throw new VisualizeError("The service returned an empty visualization. Please try again.");
        return { script: res.script, warnings: res.warnings };
    } catch (error) {
        if (error instanceof VisualizeError) throw error;
        if ((error as Error).name === "AbortError") throw error;
        throw new VisualizeError(describe(error));
    }
}

/** Asks the API to turn code into a visualizer script (JSON text). */
export async function requestScript(code: string, language: "javascript" | "python", signal?: AbortSignal): Promise<string> {
    return (await requestVisualization(code, language, signal)).script;
}

/** The ForgeCode path failed. `fallback` says whether the AI-simulated path may still be tried. */
export class ForgeFlowError extends Error {
    readonly fallback: boolean;
    constructor(message: string, fallback: boolean, options?: { cause?: unknown }) {
        super(message, options);
        this.name = "ForgeFlowError";
        this.fallback = fallback;
    }
}

/** Auth, quota, rate-limit and request-size errors would hit the simulated path too, so it is not tried after them. */
function allowsFallback(error: unknown): boolean {
    return !(error instanceof ApiError && [400, 401, 413, 429].includes(error.status));
}

export interface ForgeVisualization {
    script: string;
    forge: { forgeCode: string; inputSpec: ForgeInputSpec; inputs: Record<string, unknown> };
}

/**
 * Code -> ForgeCode (AI) -> recorded entries (browser sandbox) -> script text. The script is compiled here,
 * so an unusable result throws and never reaches the canvas.
 */
export async function requestForgeVisualization(code: string, language: "javascript" | "python", signal?: AbortSignal): Promise<ForgeVisualization> {
    let generated: GenerateForgeResponse;
    try {
        generated = await endpoints.generateForge({ code, language }, signal);
    } catch (error) {
        if ((error as Error).name === "AbortError") throw error;
        throw new ForgeFlowError(describe(error), allowsFallback(error), { cause: error });
    }
    const run = await runForge({ code: generated.forgeCode, inputs: generated.inputs });
    if (signal?.aborted) throw new DOMException("The request was cancelled.", "AbortError");
    if (!run.ok) throw new ForgeFlowError("the generated ForgeCode failed to run (" + run.code + "): " + run.message, true);
    const script = scriptFromEntries(run.entries);
    const compiled = compileScript(script);
    if (!compiled.ok) {
        const first = compiled.diagnostics.find((d) => d.severity === "error");
        throw new ForgeFlowError("the recorded script is invalid" + (first ? ": " + first.message : ""), true);
    }
    return { script, forge: { forgeCode: generated.forgeCode, inputSpec: generated.inputSpec, inputs: generated.inputs } };
}

/** Generates a visualization for the code in the editor, compiles it and loads it into the visualizer store. */
export function useVisualize(store: StoreApi<VisualizerStore> = visualizer) {
    const { status, openLoginModal } = useAuth();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [warning, setWarning] = useState<string | null>(null);
    const abort = useRef<AbortController | null>(null);

    useEffect(() => {
        return () => {
            abort.current?.abort();
            abort.current = null;
        };
    }, []);

    const run = useCallback(async (source: VisualizeSource, fallback: boolean) => {
        if (status === "loading") return;
        if (status !== "authed") {
            openLoginModal({ message: "Sign in to turn your code into a visualization." });
            return;
        }

        // R7: one request at a time. A repeated click or request while one is running does nothing.
        if (abort.current !== null) return;

        const { code, language } = source;
        const check = checkRunnableCode(code);
        if (!check.ok) {
            setError(check.message);
            return;
        }

        const ctl = new AbortController();
        abort.current = ctl;
        setLoading(true);
        setError(null);
        setWarning(null);

        try {
            let text = "";
            let warnings = 0;
            let forge: ForgeMetadata | null = null;
            let note: string | null = null;
            try {
                const generated = await requestForgeVisualization(code, language, ctl.signal);
                text = generated.script;
                forge = { ...generated.forge, script: generated.script };
            } catch (forgeError) {
                if ((forgeError as Error).name === "AbortError" || ctl.signal.aborted) throw forgeError;
                if (forgeError instanceof ForgeFlowError && !forgeError.fallback) throw new VisualizeError(forgeError.message);
                // R7: no automatic AI-simulated fallback for the code of an analysis report. The error is shown.
                if (!fallback) throw new VisualizeError(forgeError instanceof Error ? forgeError.message : "The code could not be executed for this visualization.");
                const reason = forgeError instanceof Error ? forgeError.message : "unknown error";
                // Never swallowed: logged for developers and explained to the person.
                console.warn("[visualize] ForgeCode failed; falling back to the AI-simulated visualization.", forgeError);
                note = "The code could not be executed for this visualization (" + reason.slice(0, 200).replace(/[.\s]+$/, "") + "), so this is an AI-simulated visualization.";
                const simulated = await requestVisualization(code, language, ctl.signal);
                text = simulated.script;
                warnings = simulated.warnings;
            }
            if (ctl.signal.aborted) return;

            const compiled = compileScript(text);
            if (!compiled.ok) {
                const first = compiled.diagnostics.find((d) => d.severity === "error");
                throw new VisualizeError(first ? `The generated visualization is invalid: ${first.message}` : "The generated visualization is invalid. Try changing your code.");
            }
            if (ctl.signal.aborted) return;

            // The script was validated above, so an invalid answer never replaces what is on the canvas.
            store.getState().loadScriptText(text);
            useWorkspace.getState().setSavedVisualization(null); // a fresh script is not a saved item yet
            useWorkspace.getState().setForge(forge, forge ? "forge" : "simulated");
            // R6: the live Forge state (inputs panel, badge) follows the new visualization.
            cancelScheduledForge();
            if (forge) {
                useForge.getState().setGenerated(forge.forgeCode, forge.inputSpec, forge.inputs);
                useForge.getState().setStatus("success");
            } else {
                useForge.getState().reset();
                useForge.getState().setMode("simulated");
            }
            // Rejected operations are shown, never hidden: the script still plays, without those operations.
            setWarning([note, rejectedMessage(Math.max(warnings, countRejected(compiled)))].filter((part): part is string => part !== null).join(" ") || null);
        } catch (e) {
            if ((e as Error).name === "AbortError") return;
            setError(e instanceof Error ? e.message : "Something went wrong while generating your visualization.");
        } finally {
            if (abort.current === ctl) {
                setLoading(false);
                abort.current = null;
            }
        }
    }, [store, status, openLoginModal]);

    /** The Visualize button: the code in the editor (R5 behaviour, including its AI-simulated fallback). */
    const visualize = useCallback(() => run(readEditor(), true), [run]);
    /** R7: the code of an analysis report. If the ForgeCode path fails there is no simulated fallback. */
    const visualizeCode = useCallback((source: VisualizeSource) => run(source, false), [run]);

    return { visualize, visualizeCode, loading, error, warning };
}
