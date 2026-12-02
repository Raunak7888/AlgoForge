/* R8-MANAGED: GeminiProvider streaming and token counting against a fake SDK. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ stream: vi.fn(), count: vi.fn(), gen: vi.fn() }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = { generateContentStream: m.stream, countTokens: m.count, generateContent: m.gen };
  },
}));
vi.mock("../../config/env", () => ({ env: { isProduction: true } }));

import { GeminiProvider } from "./gemini.provider";
import type { AIStreamEvent } from "./ai-provider";

async function* chunks(list: unknown[]) {
  for (const c of list) yield c;
}
const provider = () => new GeminiProvider({ apiKey: "k", model: "test-model" });
const messages = [{ role: "system" as const, content: "rules" }, { role: "user" as const, content: "hi" }];
async function collect(gen: AsyncGenerator<AIStreamEvent>): Promise<AIStreamEvent[]> {
  const out: AIStreamEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

describe("GeminiProvider.generateStream", () => {
  beforeEach(() => {
    m.stream.mockReset();
    m.count.mockReset();
  });

  it("normalizes chunks into ordered deltas and a final done event with the last usage", async () => {
    m.stream.mockImplementation(async () =>
      chunks([
        { text: "Hel", usageMetadata: { promptTokenCount: 10 } },
        { text: "lo", usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2, thoughtsTokenCount: 1 } },
      ]),
    );
    const ctl = new AbortController();
    const events = await collect(provider().generateStream({ messages, maxOutputTokens: 50, signal: ctl.signal }));
    expect(events).toEqual([
      { type: "delta", text: "Hel" },
      { type: "delta", text: "lo" },
      { type: "done", model: "test-model", usage: { tokensIn: 10, tokensOut: 3 } },
    ]);
    const args = m.stream.mock.calls[0][0];
    expect(args.model).toBe("test-model");
    expect(args.config).toMatchObject({ systemInstruction: "rules", maxOutputTokens: 50, abortSignal: ctl.signal });
  });
  it("skips chunks without text and still finishes", async () => {
    m.stream.mockImplementation(async () => chunks([{ text: undefined }, { text: "x" }]));
    const events = await collect(provider().generateStream({ messages }));
    expect(events.map((e) => e.type)).toEqual(["delta", "done"]);
  });
  it("turns a provider failure into BAD_GATEWAY without leaking the original error", async () => {
    m.stream.mockImplementation(async () => {
      throw new Error("secret upstream detail");
    });
    await expect(collect(provider().generateStream({ messages }))).rejects.toMatchObject({ code: "BAD_GATEWAY", message: "Gemini provider request failed." });
  });
  it("a failure in the middle of the stream propagates", async () => {
    m.stream.mockImplementation(async () =>
      (async function* () {
        yield { text: "a" };
        throw new Error("cut");
      })(),
    );
    await expect(collect(provider().generateStream({ messages }))).rejects.toMatchObject({ code: "BAD_GATEWAY" });
  });
});

describe("GeminiProvider.countTokens", () => {
  it("passes model, contents and the system instruction, and returns totalTokens", async () => {
    m.count.mockResolvedValue({ totalTokens: 321 });
    expect(await provider().countTokens({ messages })).toBe(321);
    const args = m.count.mock.calls[0][0];
    expect(args.model).toBe("test-model");
    expect(args.contents).toEqual([{ role: "user", parts: [{ text: "hi" }] }]);
    expect(args.config.systemInstruction).toBe("rules");
  });
  it("fails when the SDK gives no number", async () => {
    m.count.mockResolvedValue({});
    await expect(provider().countTokens({ messages })).rejects.toMatchObject({ code: "BAD_GATEWAY" });
  });
});
