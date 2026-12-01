/* R7-MANAGED: text from "Ask AI" lands in the assistant's input. It is never sent, never overwrites, and never comes back. */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ create: vi.fn(), send: vi.fn() }));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isPending: false, isError: false, error: null }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ setQueryData: vi.fn(), invalidateQueries: vi.fn(), removeQueries: vi.fn() }),
}));
vi.mock("@/lib/query", () => ({ useExplainSessions: () => ({ data: { data: [] }, isPending: false }) }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ openLoginModal: vi.fn() }), useFeatureState: () => "ready" }));
vi.mock("@/lib/api/endpoints", () => ({ endpoints: { createExplainSession: m.create, sendExplainMessage: m.send } }));
vi.mock("@/lib/assistant/context", () => ({
  readSources: () => ({ language: "javascript", code: "", script: null, step: null, algorithmSlug: null }),
  readAssistantContext: () => ({}),
}));
vi.mock("../ui/loader", () => ({ LoaderOne: () => null }));
vi.mock("./Markdown", () => ({ Markdown: () => null }));

import { useUiStore } from "@/lib/ui/store";
import AIChatDrawer from "./AiChatDrawer";

Element.prototype.scrollIntoView = vi.fn();

afterEach(cleanup);
const box = () => screen.getByLabelText("Message to the assistant") as HTMLTextAreaElement;

describe("AIChatDrawer prefill", () => {
  beforeEach(() => {
    m.create.mockReset();
    m.send.mockReset();
    useUiStore.setState({ assistantOpen: false, assistantPrefill: null });
  });

  it("fills the input, clears the prefill, and sends nothing", async () => {
    useUiStore.getState().askAssistant("Explain this bottleneck: Nested loops");
    render(<AIChatDrawer open onClose={() => {}} />);
    await waitFor(() => expect(box().value).toBe("Explain this bottleneck: Nested loops"));
    expect(useUiStore.getState().assistantPrefill).toBeNull();
    expect(m.create).not.toHaveBeenCalled();
    expect(m.send).not.toHaveBeenCalled();
  });
  it("adds below an unsent message instead of overwriting it", async () => {
    render(<AIChatDrawer open onClose={() => {}} />);
    fireEvent.change(box(), { target: { value: "my draft" } });
    act(() => useUiStore.getState().askAssistant("Explain this bottleneck: x"));
    await waitFor(() => expect(box().value).toBe("my draft\n\nExplain this bottleneck: x"));
  });
  it("does not come back when the drawer is opened again", async () => {
    useUiStore.getState().askAssistant("Explain this bottleneck: x");
    const first = render(<AIChatDrawer open onClose={() => {}} />);
    await waitFor(() => expect(box().value).not.toBe(""));
    first.unmount();
    render(<AIChatDrawer open onClose={() => {}} />);
    expect(box().value).toBe("");
  });
});
