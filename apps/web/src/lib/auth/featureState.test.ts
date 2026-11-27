/* R2-MANAGED: the visualize feature key */
import { describe, expect, it } from "vitest";
import type { CapabilitiesResponse } from "@algoforge/contracts";
import { resolveFeatureState } from "./featureState";

const caps = (visualize: boolean): CapabilitiesResponse => ({
    analysis: visualize,
    assistant: visualize,
    sharing: true,
    savedWork: true,
    visualize,
    limits: { codeMaxChars: 1, scriptMaxChars: 1, messageMaxChars: 1 },
});
const input = (over: Partial<Parameters<typeof resolveFeatureState>[1]> = {}) => ({
    authStatus: "authed" as const,
    capabilities: caps(true),
    capabilitiesLoading: false,
    mockEnabled: false,
    uiReady: true,
    ...over,
});

describe("resolveFeatureState('visualize')", () => {
    it("is ready for a signed-in person when the server offers it", () => {
        expect(resolveFeatureState("visualize", input())).toBe("ready");
    });
    it("asks guests to sign in", () => {
        expect(resolveFeatureState("visualize", input({ authStatus: "guest" }))).toBe("needs-account");
    });
    it("is unavailable when the server has no AI (preview only where samples are enabled)", () => {
        expect(resolveFeatureState("visualize", input({ capabilities: caps(false) }))).toBe("unavailable");
        expect(resolveFeatureState("visualize", input({ capabilities: caps(false), mockEnabled: true }))).toBe("preview");
        expect(resolveFeatureState("visualize", input({ capabilities: undefined }))).toBe("unavailable");
    });
    it("is loading while capabilities load", () => {
        expect(resolveFeatureState("visualize", input({ capabilitiesLoading: true }))).toBe("loading");
    });
});
