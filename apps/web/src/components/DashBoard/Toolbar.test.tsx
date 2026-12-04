/* R7-MANAGED: the toolbar opens and closes the assistant through the shared store. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useUiStore } from "@/lib/ui/store";
import { TooltipProvider } from "../ui/tooltip";
import Toolbar from "./Toolbar";

afterEach(cleanup);

describe("Toolbar assistant button", () => {
  beforeEach(() => useUiStore.setState({ assistantOpen: false, assistantPrefill: null }));

  it("toggles the shared assistant state", () => {
    render(
      <TooltipProvider>
        <Toolbar activeFeature="analysis" setActiveFeature={() => {}} openShare={() => {}} />
      </TooltipProvider>,
    );
    const button = screen.getByRole("button", { name: "AI assistant" });
    fireEvent.click(button);
    expect(useUiStore.getState().assistantOpen).toBe(true);
    fireEvent.click(button);
    expect(useUiStore.getState().assistantOpen).toBe(false);
  });
});
