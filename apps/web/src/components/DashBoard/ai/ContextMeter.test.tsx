/* R8-MANAGED */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ContextMeter } from "./ContextMeter";

afterEach(cleanup);

describe("ContextMeter", () => {
  it("shows usage, the limit and the percentage", () => {
    render(<ContextMeter used={40_000} limit={200_000} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("20");
    expect(screen.getByTestId("context-meter").textContent).toContain("40k / 200k tokens");
    expect(screen.getByTestId("context-meter").textContent).not.toMatch(/almost full/);
  });
  it("warns at 80% and above, not below", () => {
    render(<ContextMeter used={160_000} limit={200_000} />);
    expect(screen.getByTestId("context-meter").textContent).toMatch(/almost full/);
    cleanup();
    render(<ContextMeter used={159_000} limit={200_000} />);
    expect(screen.getByTestId("context-meter").textContent).not.toMatch(/almost full/);
  });
  it("copes with missing usage data", () => {
    render(<ContextMeter />);
    expect(screen.getByTestId("context-meter-empty")).toBeTruthy();
    cleanup();
    render(<ContextMeter used={5} limit={0} />);
    expect(screen.getByTestId("context-meter-empty")).toBeTruthy();
  });
});
