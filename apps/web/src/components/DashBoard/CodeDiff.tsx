"use client";
/* R7-MANAGED: read-only comparison of the analyzed code with the optimized code (Monaco DiffEditor).
 * Loaded with next/dynamic (ssr: false) by Analysis.tsx, and only after the person asks to compare. */
import { DiffEditor } from "@monaco-editor/react";
import type * as Monaco from "monaco-editor";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AnalysisLanguage } from "@algoforge/contracts";
import { registerCustomTheme } from "@/components/CodeEditor/lib/monacoTheme";
import { resolveMonoFontFamily } from "@/lib/fonts";

export type DiffState = "missing" | "same" | "different";

const lf = (text: string): string => text.replace(/\r\n?/g, "\n");

/** What the comparison can honestly show. A missing side or two equal sides never render an empty diff. */
export function diffState(original: string | null | undefined, modified: string | null | undefined): DiffState {
  if (typeof original !== "string" || typeof modified !== "string") return "missing";
  if (original.trim() === "" || modified.trim() === "") return "missing";
  return lf(original).trimEnd() === lf(modified).trimEnd() ? "same" : "different";
}

const NARROW_PX = 640;
const HEIGHT_PX = 360;
const NOTE = "rounded-lg border border-white/8 px-4 py-3 text-[13px] text-zinc-400";

interface Props {
  original: string | null | undefined;
  modified: string | null | undefined;
  language: AnalysisLanguage;
}

export function CodeDiff({ original, modified, language }: Props) {
  const state = diffState(original, modified);
  const box = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const font = useMemo(() => resolveMonoFontFamily(), []);

  // On a narrow container the two sides are shown as one inline view.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setNarrow(el.clientWidth < NARROW_PX));
    observer.observe(el);
    return () => observer.disconnect();
  }, [state]);

  const options = useMemo<Monaco.editor.IDiffEditorConstructionOptions>(
    () => ({
      readOnly: true,
      originalEditable: false,
      renderSideBySide: !narrow,
      automaticLayout: true,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      renderOverviewRuler: false,
      fontSize: 12.5,
      fontFamily: font,
      wordWrap: "on",
    }),
    [narrow, font],
  );

  if (state === "missing") {
    return (
      <p role="status" className={NOTE}>
        The original or the optimized code is not available, so there is nothing to compare.
      </p>
    );
  }
  if (state === "same") {
    return (
      <p role="status" className={NOTE}>
        The optimized code is identical to the original.
      </p>
    );
  }
  return (
    <div ref={box} data-code-diff className="overflow-hidden rounded-lg border border-white/8" style={{ height: HEIGHT_PX }}>
      <DiffEditor
        height="100%"
        original={original ?? ""}
        modified={modified ?? ""}
        language={language}
        theme="warm-dark"
        beforeMount={(monaco) => registerCustomTheme(monaco)}
        options={options}
        loading={<div aria-busy aria-label="Loading comparison" className="h-full animate-pulse bg-white/5" />}
      />
    </div>
  );
}
