"use client";
/* R6-MANAGED: the collapsible Inputs strip above the canvas. Fields are generated from the input specification. */
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import type { StoreApi } from "zustand/vanilla";
import { validateForgeInputs, type ForgeInputField, type ForgeInputSpec } from "@algoforge/contracts";
import { cancelScheduledForge } from "@/lib/forge/detach";
import { addEdge, addVertex, asGraph, parseIntList, parseWholeNumber, randomValue, removeEdge, removeVertex, renameVertex, setEdgeEnd, setEdgeWeight, type FieldOf, type GraphValue } from "@/lib/forge/fields";
import { executeForge, repairForge, scheduleForgeRun } from "@/lib/forge/rerun";
import { useForge, type ForgeInputValues, type ForgeStore } from "@/lib/forge/store";
import { visualizer } from "../engine/instance";
import type { VisualizerStore } from "../engine/store";
import { btn, inputCls } from "../shared/styles";

type Commit = (value: unknown, source?: "user" | "program") => void;
const small = `${btn} h-6 px-2 text-xs`;
const errCls = "text-xs text-destructive";

/** One readable problem per field, from the shared validator (the single source of truth). */
export function problemsByField(spec: ForgeInputSpec, inputs: ForgeInputValues): Record<string, string> {
  const out: Record<string, string> = {};
  const checked = validateForgeInputs(spec, inputs);
  if (checked.ok) return out;
  for (const e of checked.errors) {
    if (e.field === "" || e.field in out) continue;
    const label = spec.find((f) => f.name === e.field)?.label ?? e.field;
    out[e.field] = `${label} ${e.message}`;
  }
  return out;
}

function LocalError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" data-field-error className={errCls}>
      {message}
    </p>
  ) : null;
}

function IntControl({ field, value, invalid, onCommit }: { field: FieldOf<"int">; value: unknown; invalid: boolean; onCommit: (v: number) => void }) {
  const [text, setText] = useState(typeof value === "number" ? String(value) : "");
  const [local, setLocal] = useState<string | null>(null);
  return (
    <>
      <input
        id={`forge-${field.name}`}
        type="number"
        inputMode="numeric"
        step={1}
        min={field.min}
        max={field.max}
        value={text}
        aria-invalid={invalid || local !== null}
        className={`${inputCls} h-8 py-0`}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          const n = parseWholeNumber(next);
          if (n === null) setLocal("Enter a whole number.");
          else {
            setLocal(null);
            onCommit(n);
          }
        }}
      />
      <LocalError message={local} />
    </>
  );
}

function ArrayControl({ field, value, invalid, onCommit }: { field: FieldOf<"intArray">; value: unknown; invalid: boolean; onCommit: Commit }) {
  const list = Array.isArray(value) ? value.filter((n): n is number => typeof n === "number") : [];
  const [text, setText] = useState(list.join(", "));
  const [local, setLocal] = useState<string | null>(null);
  return (
    <>
      <input
        id={`forge-${field.name}`}
        type="text"
        value={text}
        placeholder="5, 3, 8, 1"
        aria-invalid={invalid || local !== null}
        className={`${inputCls} h-8 py-0 font-mono`}
        onChange={(e) => {
          setText(e.target.value);
          const parsed = parseIntList(e.target.value);
          if (!parsed.ok) setLocal(parsed.message);
          else {
            setLocal(null);
            onCommit(parsed.values, "user");
          }
        }}
      />
      <LocalError message={local} />
      {list.length > 0 && (
        <ul aria-label={`${field.label} values`} className="flex flex-wrap gap-1">
          {list.map((n, i) => (
            <li key={i} className="inline-flex items-center gap-1 rounded-md border border-primary-foreground/15 px-1.5 font-mono text-[11px]">
              {n}
              <button type="button" aria-label={`Remove ${n}`} className="text-muted-foreground hover:text-primary-foreground" onClick={() => onCommit(list.filter((_, j) => j !== i), "program")}>
                {"\u00d7"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function GraphControl({ field, value, onCommit }: { field: FieldOf<"graph">; value: unknown; onCommit: Commit }) {
  const g = asGraph(value);
  const set = (next: GraphValue | null) => {
    if (next) onCommit(next, "user");
  };
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-primary-foreground/10 p-2">
      <div aria-label="Vertices" className="flex flex-wrap items-center gap-1.5">
        {g.vertices.map((label, i) => (
          <span key={i} className="inline-flex items-center gap-1">
            <input aria-label={`Vertex ${i + 1} label`} className={`${inputCls} h-7 w-16 py-0`} value={label} onChange={(e) => set(renameVertex(g, i, e.target.value))} />
            <button type="button" className={small} aria-label={`Remove vertex ${label}`} disabled={g.vertices.length <= 1} onClick={() => set(removeVertex(g, i))}>
              {"\u00d7"}
            </button>
          </span>
        ))}
        <button type="button" className={small} disabled={g.vertices.length >= field.maxVertices} onClick={() => set(addVertex(g, field))}>
          Add vertex
        </button>
      </div>
      <ul aria-label="Edges" className="flex flex-col gap-1">
        {g.edges.map((e, i) => (
          <li key={i} className="flex flex-wrap items-center gap-1.5">
            {([0, 1] as const).map((end) => (
              <span key={end} className="inline-flex items-center gap-1.5">
                {end === 1 && <span aria-hidden>{field.directed ? "\u2192" : "\u2014"}</span>}
                <select aria-label={`Edge ${i + 1} ${end === 0 ? "from" : "to"}`} className={`${inputCls} h-7 w-20 py-0`} value={e[end]} onChange={(ev) => set(setEdgeEnd(g, i, end, Number(ev.target.value)))}>
                  {g.vertices.map((label, k) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </span>
            ))}
            {field.weighted && (
              <input
                type="number"
                step={1}
                aria-label={`Edge ${i + 1} weight`}
                className={`${inputCls} h-7 w-16 py-0`}
                value={e[2] ?? 1}
                onChange={(ev) => {
                  const w = parseWholeNumber(ev.target.value);
                  if (w !== null) set(setEdgeWeight(g, i, w));
                }}
              />
            )}
            <button type="button" className={small} aria-label={`Remove edge ${i + 1}`} onClick={() => set(removeEdge(g, i))}>
              {"\u00d7"}
            </button>
          </li>
        ))}
      </ul>
      <div>
        <button type="button" className={small} disabled={g.edges.length >= field.maxEdges || g.vertices.length < 2} onClick={() => set(addEdge(g, field))}>
          Add edge
        </button>
      </div>
    </div>
  );
}

export function FieldView({ field, value, error, onCommit }: { field: ForgeInputField; value: unknown; error?: string; onCommit: Commit }) {
  let control: ReactNode;
  switch (field.kind) {
    case "int":
      control = <IntControl field={field} value={value} invalid={!!error} onCommit={(v) => onCommit(v, "user")} />;
      break;
    case "intArray":
      control = <ArrayControl field={field} value={value} invalid={!!error} onCommit={onCommit} />;
      break;
    case "string":
      control = (
        <input id={`forge-${field.name}`} type="text" className={`${inputCls} h-8 py-0`} value={typeof value === "string" ? value : ""} aria-invalid={!!error} onChange={(e) => onCommit(e.target.value, "user")} />
      );
      break;
    case "bool":
      control = (
        <input id={`forge-${field.name}`} type="checkbox" className="h-4 w-4 accent-[#FF430F]" checked={value === true} onChange={(e) => onCommit(e.target.checked, "user")} />
      );
      break;
    case "graph":
      control = <GraphControl field={field} value={value} onCommit={onCommit} />;
      break;
  }
  return (
    <div data-input-field={field.name} className="flex min-w-48 flex-1 basis-56 flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium" htmlFor={`forge-${field.name}`}>
          {field.label}
        </label>
        <button type="button" className={small} aria-label={`Random ${field.label}`} onClick={() => onCommit(randomValue(field), "program")}>
          Random
        </button>
      </div>
      {control}
      {field.description && <p className="text-[11px] text-muted-foreground">{field.description}</p>}
      {error && (
        <p role="alert" data-field-error className={errCls}>
          {error}
        </p>
      )}
    </div>
  );
}

export function InputPanel({ store = visualizer, forge, onRun, onSchedule, repair = true }: { store?: StoreApi<VisualizerStore>; forge?: ForgeStore; onRun?: () => unknown; onSchedule?: () => void; repair?: boolean }) {
  const useForgeState: ForgeStore = forge ?? useForge;
  const schedule = () => (onSchedule ? onSchedule() : scheduleForgeRun(store));
  const execute = () => (onRun ? onRun() : executeForge(store));
  const forgeCode = useForgeState((s) => s.forgeCode);
  const spec = useForgeState((s) => s.inputSpec);
  const inputs = useForgeState((s) => s.inputs);
  const mode = useForgeState((s) => s.mode);
  const status = useForgeState((s) => s.status);
  const error = useForgeState((s) => s.error);
  const revision = useForgeState((s) => s.revision);
  const [open, setOpen] = useState(true);
  const [repairing, setRepairing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const bodyId = useId();

  // A run still waiting for its debounce must not outlive the panel.
  useEffect(() => () => cancelScheduledForge(), []);

  const problems = useMemo(() => problemsByField(spec, inputs), [spec, inputs]);

  if (forgeCode === null) return null;
  const failed = status === "error" && error !== null;
  if (spec.length === 0 && !failed) return null;

  const blocked = Object.keys(problems).length > 0;
  const busy = status === "running" || repairing;
  const detached = mode !== "forge";

  const commit = (name: string): Commit => (value, source = "user") => {
    const st = useForgeState.getState();
    st.setInputs({ ...st.inputs, [name]: value }, source);
    if (st.mode === "forge") schedule();
  };
  const resetDefaults = () => {
    const st = useForgeState.getState();
    st.setInputs({ ...st.defaults }, "program");
    if (st.mode === "forge") schedule();
  };
  const runNow = () => {
    cancelScheduledForge();
    void execute();
  };
  const reattach = () => {
    useForgeState.getState().setMode("forge");
    runNow();
  };
  const fix = async () => {
    setRepairing(true);
    setNote(null);
    const result = await repairForge(store);
    setRepairing(false);
    setNote(result.ok ? "Repaired and run again." : result.message);
  };

  return (
    <section aria-label="Inputs" data-input-panel className="flex shrink-0 flex-col gap-2 rounded-2xl border border-primary-foreground/10 bg-card/50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={`${btn} font-semibold`} aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((o) => !o)}>
          Inputs {open ? "\u25be" : "\u25b8"}
        </button>
        {status === "running" && (
          <span role="status" className="text-xs text-muted-foreground">
            Running...
          </span>
        )}
        {repairing && (
          <span role="status" className="text-xs text-muted-foreground">
            Asking the AI to fix the code...
          </span>
        )}
      </div>

      {open && (
        <div id={bodyId} className="flex flex-col gap-2">
          {detached ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>Inputs are detached because the script was edited by hand.</span>
              <button type="button" className={small} onClick={reattach} disabled={busy}>
                Re-run from inputs
              </button>
            </div>
          ) : (
            spec.length > 0 && (
              <>
                <div className="flex flex-wrap gap-3">
                  {spec.map((field) => (
                    <FieldView key={`${field.name}:${revision}`} field={field} value={inputs[field.name]} error={problems[field.name]} onCommit={commit(field.name)} />
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={btn} onClick={resetDefaults}>
                    Reset to defaults
                  </button>
                  <button type="button" className={btn} onClick={runNow} disabled={busy || blocked}>
                    Run
                  </button>
                </div>
              </>
            )
          )}
          {failed && !detached && (
            <div className="flex flex-wrap items-center gap-2">
              <p role="alert" className={`${errCls} min-w-0 flex-1`}>
                {error}
              </p>
              {repair && (<button type="button" className={btn} onClick={() => void fix()} disabled={busy}>Fix with AI</button>)}
            </div>
          )}
          {note && (
            <p role="status" className="text-xs text-muted-foreground">
              {note}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

// R10-MANAGED: InputPanel accepts a private forge store and runner (library players).
