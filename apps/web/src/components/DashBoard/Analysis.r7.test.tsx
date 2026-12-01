/* R7-MANAGED: Apply, Compare, Ask AI and Visualize in the analysis report. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalysisResult } from "@algoforge/contracts";

const diff = vi.hoisted(() => ({ loaded: 0 }));

vi.mock("next/dynamic", async () => {
  const React = await import("react");
  return {
    default: (loader: () => Promise<React.ComponentType<Record<string, unknown>>>) => {
      const Lazy = React.lazy(async () => ({ default: await loader() }));
      const Wrapper = (props: Record<string, unknown>) => React.createElement(React.Suspense, { fallback: null }, React.createElement(Lazy, props));
      return Wrapper;
    },
  };
});
vi.mock("./CodeDiff", async () => {
  const { createElement } = await import("react");
  diff.loaded += 1;
  return {
    CodeDiff: (p: { original: string; modified: string }) => createElement("div", { "data-testid": "diff-stub", "data-original": p.original, "data-modified": p.modified }),
  };
});
vi.mock("recharts", async () => {
  const { createElement } = await import("react");
  const Box = ({ children }: { children?: React.ReactNode }) => createElement("div", null, children);
  return { Area: Box, AreaChart: Box, CartesianGrid: Box, ResponsiveContainer: Box, Tooltip: Box, XAxis: Box, YAxis: Box };
});

import { ResultsScreen } from "./Analysis";

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
const g = globalThis as Record<string, unknown>;
g.ResizeObserver ??= Observer;
g.IntersectionObserver ??= Observer;

const RESULT: AnalysisResult = {
  summary: "A summary.",
  complexity: { time: { best: "O(1)", average: "O(n)", worst: "O(n)" }, space: "O(1)" },
  breakdown: { approach: "Scan.", steps: ["Visit each item"] },
  bottlenecks: [{ issue: "Nested loops", impact: "Slow", location: "line 2" }],
  antiPatterns: [],
  improvements: [{ suggestion: "Use a Set", expectedImpact: "Faster" }],
  optimizedCode: "OPTIMIZED CODE",
  edgeCases: ["Empty array"],
  readabilityScore: 80,
};

afterEach(cleanup);

describe("ResultsScreen R7 actions", () => {
  beforeEach(() => {
    diff.loaded = 0;
  });

  it("shows no editor-only action by default (public pages and samples)", () => {
    render(<ResultsScreen language="javascript" result={RESULT} onReset={() => {}} />);
    expect(screen.queryByRole("button", { name: "Apply to editor" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Compare with original" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Visualize this code" })).toBeNull();
    expect(screen.queryAllByRole("button", { name: /Ask AI/ })).toHaveLength(0);
  });
  it("Apply to editor passes the optimized code", () => {
    const apply = vi.fn();
    render(<ResultsScreen language="javascript" result={RESULT} onReset={() => {}} onApplyCode={apply} />);
    fireEvent.click(screen.getByRole("button", { name: "Apply to editor" }));
    expect(apply).toHaveBeenCalledWith("OPTIMIZED CODE");
  });
  it("loads the diff only after Compare with original is pressed", async () => {
    render(<ResultsScreen language="javascript" result={RESULT} onReset={() => {}} originalCode="ORIGINAL CODE" />);
    expect(diff.loaded).toBe(0);
    expect(screen.queryByTestId("diff-stub")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Compare with original" }));
    const stub = await screen.findByTestId("diff-stub");
    expect(diff.loaded).toBe(1);
    expect(stub.getAttribute("data-original")).toBe("ORIGINAL CODE");
    expect(stub.getAttribute("data-modified")).toBe("OPTIMIZED CODE");
  });
  it("offers no comparison without the original code", () => {
    render(<ResultsScreen language="javascript" result={RESULT} onReset={() => {}} originalCode={null} onApplyCode={() => {}} />);
    expect(screen.queryByRole("button", { name: "Compare with original" })).toBeNull();
  });
  it("Ask AI sends a contextual prefill for bottlenecks, improvements and edge cases", () => {
    const ask = vi.fn();
    render(<ResultsScreen language="javascript" result={RESULT} onReset={() => {}} onAskAI={ask} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Ask AI about this bottleneck" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Ask AI about this improvement" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Ask AI about this edge case" })[0]);
    expect(ask.mock.calls.map((c) => c[0])).toEqual([
      "Explain this bottleneck: Nested loops (line 2)",
      "Show me how to apply this improvement: Use a Set",
      "How should my code handle this edge case: Empty array",
    ]);
  });
  it("Visualize this code calls its handler", () => {
    const visualize = vi.fn();
    render(<ResultsScreen language="javascript" result={RESULT} onReset={() => {}} onVisualize={visualize} />);
    fireEvent.click(screen.getByRole("button", { name: "Visualize this code" }));
    expect(visualize).toHaveBeenCalledTimes(1);
  });
});
