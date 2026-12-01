import { create } from "zustand";

/**
 * R7: small shared UI state for the AI assistant drawer. One source of truth for "is it open" and for text that
 * another part of the dashboard wants to put in the assistant's input. No chat data lives here: sessions and
 * messages stay in React Query and in the drawer.
 */
export interface UiStore {
  assistantOpen: boolean;
  /** Text waiting to be placed in the assistant's input. It is never sent automatically. */
  assistantPrefill: string | null;

  openAssistant: () => void;
  /** Closing also drops text nobody consumed, so it can never reappear on the next open. */
  closeAssistant: () => void;
  toggleAssistant: () => void;
  setAssistantPrefill: (text: string | null) => void;
  /** Opens the drawer with text waiting for its input. */
  askAssistant: (text: string) => void;
  /** Returns the waiting text and clears it. Null when nothing is waiting. */
  consumeAssistantPrefill: () => string | null;
}

const blankToNull = (text: string | null): string | null => (text === null || text.trim() === "" ? null : text);

export const useUiStore = create<UiStore>()((set, get) => ({
  assistantOpen: false,
  assistantPrefill: null,

  openAssistant: () => set({ assistantOpen: true }),
  closeAssistant: () => set({ assistantOpen: false, assistantPrefill: null }),
  toggleAssistant: () => set((s) => (s.assistantOpen ? { assistantOpen: false, assistantPrefill: null } : { assistantOpen: true })),
  setAssistantPrefill: (text) => set({ assistantPrefill: blankToNull(text) }),
  askAssistant: (text) => set({ assistantPrefill: blankToNull(text), assistantOpen: true }),
  consumeAssistantPrefill: () => {
    const text = get().assistantPrefill;
    if (text !== null) set({ assistantPrefill: null });
    return text;
  },
}));
