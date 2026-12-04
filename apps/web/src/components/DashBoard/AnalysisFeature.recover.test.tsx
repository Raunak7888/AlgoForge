/* R7-MANAGED: an analysis whose result cannot be shown can be re-run from its stored code and language. Never automatically. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ runAnalysis: vi.fn(), client: { marker: "query-client" } }));

vi.mock("@/lib/workspace/analysis-run", () => ({ runAnalysis: m.runAnalysis }));
vi.mock("@/components/auth/FeatureGate", () => ({ FeatureGate: ({ ready }: { ready: React.ReactNode }) => ready }));
vi.mock("@/lib/query", () => ({ useAnalysisQuota: () => ({ data: undefined }), useCapabilities: () => ({ data: undefined }) }));
vi.mock("@/lib/auth", () => ({ useFeatureState: () => "ready" }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => m.client }));
vi.mock("./SampleAnalysis", () => ({ SampleAnalysisPanel: () => null }));
vi.mock("./Analysis", () => ({
  ANALYSIS_COPY: { signInTitle: "", signInBody: "", unavailableTitle: "", unavailableBody: "" },
  ResultsScreen: () => null,
}));

import { useWorkspace } from "@/lib/workspace/store";
import AnalysisFeature from "./AnalysisFeature";

afterEach(cleanup);

describe("unreadable analysis", () => {
  beforeEach(() => {
    m.runAnalysis.mockReset();
    useWorkspace.getState().reset();
  });

  it("offers Re-run analysis, and re-runs with the stored code and language only when pressed", () => {
    useWorkspace.getState().openAnalysis({ id: "a1", code: "def f(): pass", language: "python", result: null, title: null });
    render(<AnalysisFeature />);
    expect(screen.getByRole("status").textContent).toMatch(/can no longer be shown/);
    expect(m.runAnalysis).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Re-run analysis" }));
    expect(m.runAnalysis).toHaveBeenCalledTimes(1);
    expect(m.runAnalysis).toHaveBeenCalledWith(m.client, { code: "def f(): pass", language: "python" });
  });
  it("says so when the stored record has no code", () => {
    useWorkspace.getState().openAnalysis({ id: "a1", code: "", language: "javascript", result: null, title: null });
    render(<AnalysisFeature />);
    expect(screen.queryByRole("button", { name: "Re-run analysis" })).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/cannot be re-run/);
  });
});
