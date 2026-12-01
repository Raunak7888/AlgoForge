/* R7-MANAGED: the diff shows the right sides, is read only, and never renders an empty or misleading diff. */
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@monaco-editor/react", () => ({
  DiffEditor: (p: { original: string; modified: string; language: string; options?: { readOnly?: boolean; originalEditable?: boolean } }) =>
    createElement("div", {
      "data-testid": "diff-stub",
      "data-original": p.original,
      "data-modified": p.modified,
      "data-language": p.language,
      "data-readonly": String(p.options?.readOnly),
      "data-original-editable": String(p.options?.originalEditable),
    }),
}));
vi.mock("@/lib/fonts", () => ({ resolveMonoFontFamily: () => "monospace" }));
vi.mock("@/components/CodeEditor/lib/monacoTheme", () => ({ registerCustomTheme: vi.fn() }));

import { CodeDiff, diffState } from "./CodeDiff";

(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(cleanup);

describe("diffState", () => {
  it("tells missing, same and different apart", () => {
    expect(diffState(null, "x")).toBe("missing");
    expect(diffState("x", undefined)).toBe("missing");
    expect(diffState("  ", "x")).toBe("missing");
    expect(diffState("a\r\nb\n", "a\nb")).toBe("same");
    expect(diffState("a", "b")).toBe("different");
  });
});

describe("CodeDiff", () => {
  it("passes the original and the optimized code, the language, and is read only", () => {
    render(<CodeDiff original="ORIGINAL" modified="OPTIMIZED" language="python" />);
    const stub = screen.getByTestId("diff-stub");
    expect(stub.getAttribute("data-original")).toBe("ORIGINAL");
    expect(stub.getAttribute("data-modified")).toBe("OPTIMIZED");
    expect(stub.getAttribute("data-language")).toBe("python");
    expect(stub.getAttribute("data-readonly")).toBe("true");
    expect(stub.getAttribute("data-original-editable")).toBe("false");
  });
  it("shows a note instead of a diff when a side is missing", () => {
    render(<CodeDiff original={null} modified="OPTIMIZED" language="javascript" />);
    expect(screen.queryByTestId("diff-stub")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/nothing to compare/);
  });
  it("shows a note instead of a diff when both sides are the same", () => {
    render(<CodeDiff original="same" modified="same" language="javascript" />);
    expect(screen.queryByTestId("diff-stub")).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(/identical/);
  });
});
