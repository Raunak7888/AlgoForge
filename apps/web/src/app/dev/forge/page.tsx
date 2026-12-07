"use client";

import { useState } from "react";
import { notFound } from "next/navigation";
import { GenerateForgeOutputSchema, validateForgeInputs } from "@algoforge/contracts";
import { scriptFromEntries } from "@algoforge/visualizer-core";
import { runForge } from "@/lib/forge/sandbox";
import { compileScript } from "@/components/visualizers/script";
import { visualizer } from "@/components/visualizers/engine/instance";
import { countRejected, rejectedMessage } from "@/lib/workspace/rejected";
import { VisualizerPanel } from "@/components/visualizers/ui/VisualizerPanel";

export default function ForgeDevPage() {
  if (process.env.NODE_ENV === "production") notFound();

  const [text, setText] = useState("");
  const [status, setStatus] = useState<string>("Paste the JSON and press Run.");
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch (e) {
        setStatus("Not valid JSON: " + (e as Error).message);
        return;
      }
      const parsed = GenerateForgeOutputSchema.safeParse(raw);
      if (!parsed.success) {
        setStatus("Wrong shape: " + parsed.error.issues.map((i) => i.path.join(".") + " " + i.message).join("; "));
        return;
      }
      const { forgeCode, inputSpec, inputs } = parsed.data;
      const checked = validateForgeInputs(inputSpec, inputs);
      if (!checked.ok) {
        setStatus("Bad inputs: " + checked.errors.map((e) => e.field + " " + e.message).join("; "));
        return;
      }
      const result = await runForge({ code: forgeCode, inputs });
      if (!result.ok) {
        setStatus("Run failed (" + result.code + "): " + result.message);
        return;
      }
      const script = scriptFromEntries(result.entries);
      const compiled = compileScript(script);
      if (!compiled.ok) {
        const first = compiled.diagnostics.find((d) => d.severity === "error");
        setStatus("Script invalid: " + (first?.message ?? "unknown"));
        return;
      }
      visualizer.getState().loadScriptText(script);
      const rejected = rejectedMessage(countRejected(compiled));
      setStatus("OK: " + result.stepCount + " steps. " + (rejected ?? "0 rejected operations."));
    } finally {
      setBusy(false);
    }
  }

  return (
  <main
    style={{
      display: "flex",
      flexDirection: "column",
      height: "100vh",
      overflow: "hidden",
    }}
  >
    {/* ~95% height for VisualizerPanel */}
    <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
      <VisualizerPanel />
    </div>

    {/* Bottom 5% bar for JSON + Run button */}
    <div
      style={{
        flex: "0 0 5%",
        minHeight: 40,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "4px 8px",
        borderTop: "1px solid #222",
      }}
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={false}
        placeholder='{"forgeCode": "...", "inputSpec": [...], "inputs": {...}}'
        style={{
          flex: 1,
          height: "100%",
          resize: "none",
          fontFamily: "monospace",
        }}
      />
      <button onClick={run} disabled={busy} style={{ height: "100%", padding: "0 14px" }}>
        {busy ? "Running..." : "Run"}
      </button>
      {status && <span style={{ whiteSpace: "nowrap" }}>{status}</span>}
    </div>
  </main>
);
}