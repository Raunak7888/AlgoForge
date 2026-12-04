/* R2-MANAGED: capabilities service reads the real AI configuration */
import { beforeEach, describe, expect, it, vi } from "vitest";

const envMock = vi.hoisted(() => ({ geminiApiKey: "", ai: { model: "" } }));
vi.mock("../config/env", () => ({ env: envMock }));

import { capabilitiesService } from "./capabilities.service";

describe("capabilitiesService.get", () => {
  beforeEach(() => {
    envMock.geminiApiKey = "";
    envMock.ai.model = "";
  });

  it("disables visualize when GEMINI_API_KEY is unset", () => {
    envMock.ai.model = "some-model";
    expect(capabilitiesService.get().visualize).toBe(false);
  });

  it("disables visualize when no model is chosen", () => {
    envMock.geminiApiKey = "key";
    expect(capabilitiesService.get().visualize).toBe(false);
  });

  it("enables visualize when the key and the model are set", () => {
    envMock.geminiApiKey = "key";
    envMock.ai.model = "some-model";
    const c = capabilitiesService.get();
    expect(c.visualize).toBe(true);
    expect(c.analysis).toBe(true);
    expect(c.assistant).toBe(true);
  });
});
