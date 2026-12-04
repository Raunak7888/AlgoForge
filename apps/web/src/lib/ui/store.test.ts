/* R7-MANAGED: the shared assistant UI state. */
import { beforeEach, describe, expect, it } from "vitest";
import { useUiStore } from "./store";

const s = () => useUiStore.getState();

describe("useUiStore", () => {
  beforeEach(() => useUiStore.setState({ assistantOpen: false, assistantPrefill: null }));

  it("opens, closes and toggles the assistant", () => {
    s().openAssistant();
    expect(s().assistantOpen).toBe(true);
    s().closeAssistant();
    expect(s().assistantOpen).toBe(false);
    s().toggleAssistant();
    expect(s().assistantOpen).toBe(true);
    s().toggleAssistant();
    expect(s().assistantOpen).toBe(false);
  });
  it("askAssistant opens the drawer and leaves the text waiting", () => {
    s().askAssistant("Explain this bottleneck: x");
    expect(s().assistantOpen).toBe(true);
    expect(s().assistantPrefill).toBe("Explain this bottleneck: x");
  });
  it("consume returns the text once and clears it", () => {
    s().askAssistant("hello there");
    expect(s().consumeAssistantPrefill()).toBe("hello there");
    expect(s().assistantPrefill).toBeNull();
    expect(s().consumeAssistantPrefill()).toBeNull();
    expect(s().assistantOpen).toBe(true);
  });
  it("closing drops text nobody consumed", () => {
    s().setAssistantPrefill("left over");
    s().openAssistant();
    s().closeAssistant();
    expect(s().assistantPrefill).toBeNull();
  });
  it("blank text is not a prefill", () => {
    s().setAssistantPrefill("   ");
    expect(s().assistantPrefill).toBeNull();
    s().askAssistant("");
    expect(s().assistantPrefill).toBeNull();
  });
});
