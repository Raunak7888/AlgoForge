/* R8-MANAGED: the SSE parser and the assistant stream reader. */
import { describe, expect, it, vi } from "vitest";
import { createSseParser, readExplainStream, SseProtocolError } from "./sse";

const enc = new TextEncoder();
const streamOf = (chunks: string[], close = true) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      for (const x of chunks) c.enqueue(enc.encode(x));
      if (close) c.close();
    },
  });
const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const DONE = {
  userMessage: { id: "1", seq: 1, role: "user", content: "q", createdAt: "2026-12-01T00:00:00.000Z" },
  assistantMessage: { id: "2", seq: 2, role: "assistant", content: "a", createdAt: "2026-12-01T00:00:01.000Z" },
  usage: { used: 10, limit: 100 },
};

describe("createSseParser", () => {
  it("reads several events from one chunk", () => {
    const p = createSseParser();
    expect(p.push("event: delta\ndata: 1\n\nevent: delta\ndata: 2\n\n")).toEqual([{ event: "delta", data: "1" }, { event: "delta", data: "2" }]);
  });
  it("reassembles a frame split anywhere, even inside a line", () => {
    const text = "event: delta\ndata: hello\n\nevent: done\ndata: {}\n\n";
    for (let size = 1; size < text.length; size += 3) {
      const p = createSseParser();
      const out = [];
      for (let i = 0; i < text.length; i += size) out.push(...p.push(text.slice(i, i + size)));
      expect(out).toEqual([{ event: "delta", data: "hello" }, { event: "done", data: "{}" }]);
    }
  });
  it("handles CRLF (also split across chunks) and LF", () => {
    expect(createSseParser().push("event: delta\r\ndata: a\r\n\r\n")).toEqual([{ event: "delta", data: "a" }]);
    const p = createSseParser();
    expect([...p.push("event: delta\r\ndata: c\r\n\r"), ...p.push("\n")]).toEqual([{ event: "delta", data: "c" }]);
  });
  it("ignores comments and joins multi-line data; defaults the event name", () => {
    const p = createSseParser();
    expect(p.push(": ping\n\n")).toEqual([]);
    expect(p.push("data: a\ndata: b\n\n")).toEqual([{ event: "message", data: "a\nb" }]);
  });
  it("discards an unfinished event at the end", () => {
    const p = createSseParser();
    p.push("event: delta\ndata: half");
    expect(p.flush()).toEqual([]);
  });
});

describe("readExplainStream", () => {
  it("delivers deltas in order and resolves with the done payload", async () => {
    const seen: string[] = [];
    const res = await readExplainStream(streamOf([frame("delta", { text: "a" }), frame("delta", { text: "b" }), frame("done", DONE)]), { onDelta: (t) => seen.push(t) });
    expect(seen).toEqual(["a", "b"]);
    expect(res.usage).toEqual({ used: 10, limit: 100 });
  });
  it("works when the bytes arrive in tiny chunks", async () => {
    const all = frame("delta", { text: "héllo" }) + frame("done", DONE);
    const bytes = enc.encode(all);
    const parts: Uint8Array[] = [];
    for (let i = 0; i < bytes.length; i += 5) parts.push(bytes.slice(i, i + 5));
    const body = new ReadableStream<Uint8Array>({ start(c) { parts.forEach((p) => c.enqueue(p)); c.close(); } });
    const seen: string[] = [];
    await readExplainStream(body, { onDelta: (t) => seen.push(t) });
    expect(seen).toEqual(["héllo"]);
  });
  it("skips a malformed delta without crashing", async () => {
    const seen: string[] = [];
    await readExplainStream(streamOf(["event: delta\ndata: {not json\n\n", frame("delta", { text: "ok" }), frame("done", DONE)]), { onDelta: (t) => seen.push(t) });
    expect(seen).toEqual(["ok"]);
  });
  it("turns an error event into the server's structured ApiError", async () => {
    const body = streamOf([frame("delta", { text: "a" }), frame("error", { error: { code: "AI_PROVIDER_TIMEOUT", message: "too slow", retryAfterSeconds: 3 } })]);
    await expect(readExplainStream(body, { onDelta: () => undefined })).rejects.toMatchObject({ name: "ApiError", code: "AI_PROVIDER_TIMEOUT", status: 504, retryAfterSeconds: 3 });
  });
  it("a stream that ends without done is a protocol error", async () => {
    await expect(readExplainStream(streamOf([frame("delta", { text: "a" })]), { onDelta: () => undefined })).rejects.toBeInstanceOf(SseProtocolError);
  });
  it("a malformed done event is a protocol error", async () => {
    await expect(readExplainStream(streamOf([frame("done", { nope: true })]), { onDelta: () => undefined })).rejects.toBeInstanceOf(SseProtocolError);
  });
  it("aborting rejects with an AbortError and stops reading", async () => {
    const ctl = new AbortController();
    const onDelta = vi.fn(() => ctl.abort());
    const body = streamOf([frame("delta", { text: "a" }), frame("delta", { text: "b" })], false);
    await expect(readExplainStream(body, { onDelta }, ctl.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(onDelta).toHaveBeenCalledTimes(1);
  });
});
