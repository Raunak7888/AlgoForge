"use client";
/* R10-MANAGED: the interactive bits of the algorithm page that are not the player: "Open in the visualizer", the copyable code block and the code tabs. */
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { Copy01Icon, PlayIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import type { ForgeInputSpec } from "@algoforge/contracts";
import { visualizer } from "@/components/visualizers/engine/instance";
import { rememberAlgorithm } from "@/lib/assistant/algorithmContext";
import { cancelScheduledForge } from "@/lib/forge/detach";
import { restoreForge } from "@/lib/forge/rerun";
import { useForge } from "@/lib/forge/store";
import { useWorkspace } from "@/lib/workspace/store";
import { saveDraft } from "@/lib/workspace/draft-storage";

export function OpenInVisualizer({ slug, script, forge, codes }: { slug: string; script: string; codes: readonly { language: string; code: string }[]; forge: { forgeCode: string; inputSpec: ForgeInputSpec; defaultInputs: Record<string, unknown> } | null }) {
  const router = useRouter();
  const open = () => {
    useWorkspace.getState().setSavedVisualization(null);
    const pick = (l: string) => codes.find((c) => c.language === l)?.code ?? "";
    useWorkspace.getState().openAlgorithm({ javascript: pick("javascript"), python: pick("python") });
    const ws = useWorkspace.getState();
    if (ws.draftAt !== null) saveDraft({ language: ws.language, codes: ws.codes, updatedAt: ws.draftAt });
    rememberAlgorithm(slug, script);
    // The recorded script shows at once; ForgeCode (if any) is then run again so the inputs and the badge are true.
    visualizer.getState().loadScriptText(script);
    cancelScheduledForge();
    if (forge) {
      void restoreForge({ forgeCode: forge.forgeCode, inputSpec: forge.inputSpec, inputs: forge.defaultInputs });
    } else {
      useForge.getState().reset();
      useWorkspace.getState().setForge(null, null);
    }
    router.push("/dashboard?tab=visualizer");
  };
  return (
    <button
      type="button"
      onClick={open}
      className="group inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-black transition-all hover:-translate-y-0.5 hover:bg-accent/90 active:translate-y-0 active:scale-[0.98]"
    >
      <HugeiconsIcon icon={PlayIcon} size={16} color="currentColor" strokeWidth={2} />
      Open in the visualizer
      <span aria-hidden className="transition-transform duration-300 group-hover:translate-x-1">→</span>
    </button>
  );
}

/** A code window with line numbers and a copy button. `headerLeft` replaces the title (the tabs use it). */
export function CodeBlock({ code, label, title, headerLeft }: { code: string; label: string; title?: string; headerLeft?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(id);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };
  return (
    <div className="overflow-hidden rounded-2xl border border-foreground/10 bg-foreground/[.03]">
      <div className="flex items-center justify-between gap-3 border-b border-foreground/10 bg-foreground/[.03] px-3 py-2">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden className="flex gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-accent" />
            <span className="h-2.5 w-2.5 rounded-full bg-foreground/25" />
            <span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
          </span>
          {headerLeft ?? <span className="truncate font-mono text-xs text-foreground/50">{title}</span>}
        </div>
        <button type="button" onClick={() => void copy()} aria-label="Copy code" className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs text-foreground/60 transition-colors hover:bg-foreground/10 hover:text-foreground">
          <motion.span key={copied ? "done" : "idle"} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.2 }} className={copied ? "text-emerald-400" : ""}>
            <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} size={14} color="currentColor" strokeWidth={1.8} />
          </motion.span>
          {copied ? "Copied" : "Copy"}
        </button>
        <span role="status" className="sr-only">{copied ? "Code copied" : ""}</span>
      </div>
      <pre tabIndex={0} aria-label={label} className="overflow-x-auto py-4 font-mono text-[12.5px] leading-6 [counter-reset:line]">
        <code>
          {code.split("\n").map((line, i) => (
            <span key={i} className="block px-4 [counter-increment:line] before:mr-5 before:inline-block before:w-5 before:select-none before:text-right before:text-foreground/25 before:content-[counter(line)]">
              {line || " "}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}

export function CodeTabs({ codes }: { codes: readonly { language: string; code: string }[] }) {
  const [lang, setLang] = useState<string | null>(null);
  const current = codes.find((c) => c.language === lang) ?? codes.find((c) => c.language === "javascript") ?? codes[0];
  if (!current) return null;
  const tabs = (
    <div role="group" aria-label="Code language" className="flex items-center gap-1">
      {codes.map((c) => {
        const on = c.language === current.language;
        return (
          <button
            key={c.language}
            type="button"
            aria-pressed={on}
            onClick={() => setLang(c.language)}
            className={`relative isolate rounded-md px-2.5 py-1 font-mono text-xs transition-colors ${on ? "text-background" : "text-foreground/60 hover:text-foreground"}`}
          >
            {on && <motion.span layoutId="code-tab" transition={{ type: "spring", stiffness: 400, damping: 34 }} className="absolute inset-0 -z-10 rounded-md bg-foreground" />}
            {c.language}
          </button>
        );
      })}
    </div>
  );
  return <CodeBlock code={current.code} label={`${current.language} code`} headerLeft={tabs} />;
}