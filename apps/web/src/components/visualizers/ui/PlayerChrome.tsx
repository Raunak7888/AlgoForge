"use client";
import { useState } from "react";
import type { StoreApi } from "zustand/vanilla";
import { useForge, type ForgeStore } from "@/lib/forge/store";
import { visualizer } from "../engine/instance";
import type { VisualizerStore } from "../engine/store";
import type { Fidelity } from "./ForgeBadge";
import { ForgeNotice, InputModal, type InputsConfig } from "./InputModal";
import { MessageDock } from "./MessageDock";
import { ShortcutsHelp, TransportBar } from "./TransportBar";
import { useTransportHotkeys } from "./useTransportHotkeys";

export interface FullscreenControl {
  active: boolean;
  toggle: () => void;
}

interface Props {
  store?: StoreApi<VisualizerStore>;
  showVisualize?: boolean;
  fidelity?: Fidelity;
  hotkeys?: boolean;
  /** Pass to show the Inputs icon button and its modal. Omit on public shared views. */
  inputs?: InputsConfig;
  /** Pass to show the full screen icon button. */
  fullscreen?: FullscreenControl;
}

/** Everything under the canvas, kept compact so the canvas gets the space: narration (only when present), one transport row, shortcut help, the inputs modal. */
export function PlayerChrome({ store = visualizer, showVisualize = true, fidelity = "live", hotkeys = true, inputs, fullscreen }: Props) {
  const [details, setDetails] = useState(false);
  const [persist, setPersist] = useState(true);
  const [help, setHelp] = useState(false);
  const [inputsOpen, setInputsOpen] = useState(false);

  const useForgeState: ForgeStore = inputs?.forge ?? useForge;
  const forgeCode = useForgeState((s) => s.forgeCode);
  const specCount = useForgeState((s) => s.inputSpec.length);
  const failed = useForgeState((s) => s.status === "error");

  const config: InputsConfig | undefined = inputs ? { ...inputs, store: inputs.store ?? store } : undefined;
  const hasForge = inputs !== undefined && forgeCode !== null;
  const hasInputs = hasForge && (specCount > 0 || failed);

  const toggleDetails = () => setDetails((d) => !d);
  const toggleHelp = () => setHelp((h) => !h);

  useTransportHotkeys(store, { messages: toggleDetails, help: toggleHelp }, hotkeys && !inputsOpen);

  return (
    <div className="flex flex-col gap-1.5">
      {hasForge && <ForgeNotice config={config} onEdit={() => setInputsOpen(true)} />}
      <MessageDock store={store} details={details} persist={persist} />
      <TransportBar
        store={store}
        options={{
          details,
          onDetails: toggleDetails,
          persist,
          onPersist: () => setPersist((p) => !p),
          help,
          onHelp: toggleHelp,
          showVisualize,
          fidelity,
          onInputs: hasInputs ? () => setInputsOpen(true) : undefined,
          inputsOpen,
          inputsAlert: hasInputs && failed,
          onFullscreen: fullscreen?.toggle,
          fullscreen: fullscreen?.active,
        }}
      />
      <ShortcutsHelp open={help} onClose={() => setHelp(false)} />
      {inputs && <InputModal open={inputsOpen} onClose={() => setInputsOpen(false)} config={config} />}
    </div>
  );
}
