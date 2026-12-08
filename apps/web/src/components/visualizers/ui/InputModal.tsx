"use client";
/* Deploy fix: the inputs of a ForgeCode visualization are edited in a modal.
 * Edits are a draft. OK applies them and runs the code once. Cancel or Esc throws the draft away. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { StoreApi } from "zustand/vanilla";
import { HugeiconsIcon } from "@hugeicons/react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { cancelScheduledForge } from "@/lib/forge/detach";
import { executeForge, repairForge } from "@/lib/forge/rerun";
import { useForge, type ForgeInputValues, type ForgeStore } from "@/lib/forge/store";
import { cn } from "@/lib/utils";
import type { VisualizerStore } from "../engine/store";
import { btn, btnPrimary } from "../shared/styles";
import { FieldView, problemsByField } from "./InputPanel";

export interface InputsConfig {
  /** The visualizer store to load the result into. Defaults to the one the player uses. */
  store?: StoreApi<VisualizerStore>;
  /** A private Forge state (library players). Defaults to the dashboard's. */
  forge?: ForgeStore;
  /** A custom runner (library players). Defaults to executeForge. */
  onRun?: () => unknown;
  /** Show "Fix with AI" after a failed run. Default true. */
  repair?: boolean;
}

const small = `${btn} h-6 px-2 text-xs`;

function InputForm({ config, onClose }: { config?: InputsConfig; onClose: () => void }) {
  const useForgeState: ForgeStore = config?.forge ?? useForge;
  const spec = useForgeState((s) => s.inputSpec);
  const stored = useForgeState((s) => s.inputs);
  const defaults = useForgeState((s) => s.defaults);
  const mode = useForgeState((s) => s.mode);
  const status = useForgeState((s) => s.status);

  const [draft, setDraft] = useState<ForgeInputValues>(() => ({ ...stored }));
  const [rev, setRev] = useState(0);

  const problems = useMemo(() => problemsByField(spec, draft), [spec, draft]);
  const blocked = Object.keys(problems).length > 0;
  const busy = status === "running";
  const detached = mode !== "forge";

  const commit = (name: string) => (value: unknown, source: "user" | "program" = "user") => {
    setDraft((d) => ({ ...d, [name]: value }));
    if (source === "program") setRev((r) => r + 1);
  };
  const resetDefaults = () => {
    setDraft({ ...defaults });
    setRev((r) => r + 1);
  };
  const apply = () => {
    if (blocked || busy) return;
    const st = useForgeState.getState();
    st.setInputs(draft, "program");
    if (detached) st.setMode("forge");
    cancelScheduledForge();
    onClose();
    void (config?.onRun ? config.onRun() : executeForge(config?.store));
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="overflow-hidden rounded-3xl border border-primary-foreground/10 bg-card/95 shadow-[0_30px_120px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl"
    >
      <header className="flex items-center gap-3 border-b border-primary-foreground/10 px-6 py-4">
        <div className="min-w-0 flex-1">
          <h2 id="forge-inputs-title" className="text-base font-semibold leading-tight tracking-tight">
            Inputs
          </h2>
          <p className="text-xs text-muted-foreground">Change the values, then press OK to run the code with them.</p>
        </div>
        <button
          type="button"
          aria-label="Close inputs"
          title="Close (Esc)"
          onClick={onClose}
          className="grid size-8 place-items-center rounded-lg border border-primary-foreground/10 text-muted-foreground outline-none transition hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-[#FF430F]/40"
        >
          <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={1.8} aria-hidden />
        </button>
      </header>

      <div className="scrollbar-thin flex max-h-[min(60vh,28rem)] flex-col gap-4 overflow-y-auto px-6 py-5">
        {detached && (
          <p role="note" className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            The script was edited by hand, so these inputs are detached. OK runs the code again with them and replaces the script.
          </p>
        )}
        {spec.length === 0 ? (
          <p className="text-sm text-muted-foreground">This visualization has no inputs.</p>
        ) : (
          <div className="flex flex-wrap gap-4">
            {spec.map((field) => (
              <FieldView key={`${field.name}:${rev}`} field={field} value={draft[field.name]} error={problems[field.name]} onCommit={commit(field.name)} />
            ))}
          </div>
        )}
        {blocked && (
          <p role="status" className="text-xs text-destructive">
            Fix the highlighted fields to continue.
          </p>
        )}
      </div>

      <footer className="flex items-center justify-between gap-2 border-t border-primary-foreground/10 bg-primary-foreground/[0.02] px-6 py-3">
        <button type="button" className={btn} onClick={resetDefaults} disabled={spec.length === 0}>
          Reset to defaults
        </button>
        <div className="flex items-center gap-2">
          <button type="button" className={btn} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btnPrimary} disabled={blocked || busy || spec.length === 0}>
            OK
          </button>
        </div>
      </footer>
    </form>
  );
}

/** A native modal <dialog>: it keeps working inside full screen mode and traps focus by itself. */
export function InputModal({ open, onClose, config }: { open: boolean; onClose: () => void; config?: InputsConfig }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="forge-inputs-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cn(
        "m-auto w-[min(92vw,40rem)] overflow-visible bg-transparent p-0 text-primary-foreground",
        "backdrop:bg-black/50 backdrop:backdrop-blur-md",
        "open:animate-in open:fade-in-0 open:zoom-in-95 open:duration-200",
      )}
    >
      {open && <InputForm config={config} onClose={onClose} />}
    </dialog>
  );
}

/** Status line under the player: running, failed (with "Edit inputs" and "Fix with AI"), repaired. */
export function ForgeNotice({ config, onEdit }: { config?: InputsConfig; onEdit: () => void }) {
  const useForgeState: ForgeStore = config?.forge ?? useForge;
  const status = useForgeState((s) => s.status);
  const error = useForgeState((s) => s.error);
  const mode = useForgeState((s) => s.mode);
  const [repairing, setRepairing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const canRepair = config?.repair !== false && !config?.onRun;

  const fix = async () => {
    setRepairing(true);
    setNote(null);
    const result = await repairForge(config?.store);
    setRepairing(false);
    setNote(result.ok ? "Repaired and run again." : result.message);
  };

  if (repairing) {
    return (
      <p role="status" className="px-1 text-xs text-muted-foreground">
        Asking the AI to fix the code...
      </p>
    );
  }
  if (status === "running") {
    return (
      <p role="status" className="px-1 text-xs text-muted-foreground">
        Running the code with your inputs...
      </p>
    );
  }
  if (status === "error" && error && mode === "forge") {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-3 py-1.5">
        <p role="alert" className="min-w-0 flex-1 text-xs text-destructive">
          {error}
        </p>
        <button type="button" className={small} onClick={onEdit}>
          Edit inputs
        </button>
        {canRepair && (
          <button type="button" className={small} onClick={() => void fix()}>
            Fix with AI
          </button>
        )}
      </div>
    );
  }
  if (note) {
    return (
      <p role="status" className="px-1 text-xs text-muted-foreground">
        {note}
      </p>
    );
  }
  return null;
}
