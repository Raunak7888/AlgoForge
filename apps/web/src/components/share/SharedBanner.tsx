"use client";
/* A thin bar above the dashboard while a shared analysis or visualization is on screen. It hides itself as soon as
 * the person runs their own analysis or loads another script, so it can never describe something that is not there. */
import { useVisualizer } from "@/components/visualizers/engine/instance";
import { btn } from "@/components/visualizers/shared/styles";
import { useOpenedShare } from "@/lib/share/opened";
import { useWorkspace } from "@/lib/workspace/store";

export default function SharedBanner() {
  const info = useOpenedShare((s) => s.info);
  const clear = useOpenedShare((s) => s.clear);
  const run = useWorkspace((s) => s.run);
  const script = useVisualizer((s) => s.scriptText);

  if (!info) return null;
  const visible = info.type === "analysis" ? run.status === "completed" && run.analysisId === null && run.result !== null : script === info.script;
  if (!visible) return null;

  const loadCode = () => {
    if (info.type !== "analysis" || info.code === undefined || info.language === undefined) return;
    const ws = useWorkspace.getState();
    const current = ws.codes[info.language] ?? "";
    if (current.trim() !== "" && current !== info.code && !window.confirm(`Replace the ${info.language} code in the editor with the shared code?`)) return;
    ws.setLanguage(info.language);
    ws.setCode(info.code);
  };
  const close = () => {
    if (info.type === "analysis") useWorkspace.getState().resetRun();
    clear();
  };

  return (
    <div role="status" data-shared-banner className="mx-1 mt-1 flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-primary-foreground/15 bg-primary-foreground/5 px-3 py-1.5 text-xs">
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{info.title}</span>
        {info.by ? ` shared by ${info.by}` : " shared with you"}. Read only.
      </span>
      {info.type === "analysis" && info.code !== undefined && (
        <button type="button" className={`${btn} h-6 px-2 text-xs`} onClick={loadCode}>
          Load code into editor
        </button>
      )}
      <button type="button" className={`${btn} h-6 px-2 text-xs`} onClick={close}>
        Close
      </button>
    </div>
  );
}
