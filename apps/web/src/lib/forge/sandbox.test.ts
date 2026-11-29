/* R4-MANAGED: host logic with a fake frame, fake timers and a fake message bus. The real iframe/worker/CSP behaviour
 * cannot be established in jsdom and is verified manually in a browser (see the phase4.sh summary). */
import { describe, expect, it } from "vitest";
import type { ForgeFrameRequest, ForgeOpTable } from "@algoforge/visualizer-core";
import { createForgeHost, FRAME_BOOT_MS, type ForgeFrameHandle, type ForgeHostDeps, type ForgeMessageEventLike } from "./sandbox";

class FakeFrame implements ForgeFrameHandle {
  readonly source: object = {};
  readonly posted: ForgeFrameRequest[] = [];
  destroyed = false;
  postFails = false;
  ready: Promise<void> = Promise.resolve();
  post(message: ForgeFrameRequest): void {
    if (this.postFails) throw new Error("post failed");
    this.posted.push(message);
  }
  destroy(): void {
    this.destroyed = true;
  }
}

function makeEnv(configure?: (frame: FakeFrame, index: number) => void) {
  const frames: FakeFrame[] = [];
  const handlers = new Set<(event: ForgeMessageEventLike) => void>();
  const timers = new Map<number, { callback: () => void; ms: number }>();
  let timerSeq = 0;
  let idSeq = 0;
  const deps: ForgeHostDeps = {
    createFrame: () => {
      const frame = new FakeFrame();
      configure?.(frame, frames.length);
      frames.push(frame);
      return frame;
    },
    listen: (handler) => {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
    setTimer: (callback, ms) => {
      const id = ++timerSeq;
      timers.set(id, { callback, ms });
      return id;
    },
    clearTimer: (handle) => {
      timers.delete(handle as number);
    },
    newId: () => `run-${++idSeq}`,
    opTable: (): ForgeOpTable => ({}),
  };
  const emit = (event: ForgeMessageEventLike) => {
    for (const handler of [...handlers]) handler(event);
  };
  const fire = (ms: number) => {
    for (const [id, timer] of [...timers]) {
      if (timer.ms === ms) {
        timers.delete(id);
        timer.callback();
      }
    }
  };
  return { deps, frames, handlers, timers, emit, fire };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const GOOD = [{ step: 1, id: "A", ds: "array", op: "initialize", values: [1] }];
const done = (id: string, entries: unknown = GOOD) => ({ id, type: "done", entries });
const REQUEST = { code: 'viz.array("A", [1]);', inputs: {}, timeoutMs: 500 };

describe("createForgeHost", () => {
  it("runs code and resolves with validated entries; listener and timers are cleaned up", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const run = host.run(REQUEST);
    await tick();
    const [frame] = env.frames;
    expect(frame.posted[0]).toMatchObject({ id: "run-1", code: REQUEST.code, inputs: {} });
    expect(env.handlers.size).toBe(1);
    env.emit({ source: frame.source, origin: "null", data: done("run-1") });
    const result = await run;
    expect(result).toEqual({ ok: true, entries: GOOD, stepCount: 1 });
    expect(env.handlers.size).toBe(0);
    expect(env.timers.size).toBe(0);
    expect(frame.destroyed).toBe(false);
  });

  it("ignores messages from another window, another origin or another run id", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const run = host.run(REQUEST);
    await tick();
    const [frame] = env.frames;
    env.emit({ source: {}, origin: "null", data: done("run-1") });
    env.emit({ source: frame.source, origin: "https://evil.example", data: done("run-1") });
    env.emit({ source: frame.source, origin: "null", data: done("run-99") });
    env.emit({ source: null, origin: "null", data: done("run-1") });
    expect(env.handlers.size).toBe(1);
    env.emit({ source: frame.source, origin: "null", data: done("run-1") });
    expect((await run).ok).toBe(true);
  });

  it("a malformed message from the frame is a protocol error and the frame is destroyed", async () => {
    for (const data of ["junk", { id: "run-1", type: "done" }, { id: "run-1", type: "other" }, null]) {
      const env = makeEnv();
      const host = createForgeHost(env.deps);
      const run = host.run(REQUEST);
      await tick();
      env.emit({ source: env.frames[0].source, origin: "null", data });
      const result = await run;
      expect(result).toMatchObject({ ok: false, code: "protocol" });
      expect(env.frames[0].destroyed).toBe(true);
      expect(env.handlers.size).toBe(0);
    }
  });

  it("invalid entries from the sandbox are not trusted", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const run = host.run(REQUEST);
    await tick();
    env.emit({ source: env.frames[0].source, origin: "null", data: done("run-1", [{ step: 1, id: "bad id", op: "x" }]) });
    expect(await run).toMatchObject({ ok: false, code: "protocol" });
    expect(env.frames[0].destroyed).toBe(true);
  });

  it("empty entries become an empty error and the frame stays", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const run = host.run(REQUEST);
    await tick();
    env.emit({ source: env.frames[0].source, origin: "null", data: done("run-1", []) });
    expect(await run).toMatchObject({ ok: false, code: "empty" });
    expect(env.frames[0].destroyed).toBe(false);
  });

  it("returns structured errors from the frame, keeps a healthy frame and reuses it", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const first = host.run(REQUEST);
    await tick();
    env.emit({ source: env.frames[0].source, origin: "null", data: { id: "run-1", type: "error", code: "limit", message: "too many" } });
    expect(await first).toEqual({ ok: false, code: "limit", message: "too many" });
    const second = host.run(REQUEST);
    await tick();
    expect(env.frames.length).toBe(1);
    env.emit({ source: env.frames[0].source, origin: "null", data: done("run-2") });
    expect((await second).ok).toBe(true);
  });

  it("maps an unknown error code to runtime and clips long messages", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const run = host.run(REQUEST);
    await tick();
    env.emit({ source: env.frames[0].source, origin: "null", data: { id: "run-1", type: "error", code: "weird", message: "x".repeat(2000) } });
    const result = await run;
    expect(result).toMatchObject({ ok: false, code: "runtime" });
    if (!result.ok) expect(result.message.length).toBeLessThanOrEqual(500);
  });

  it("times out: removes the iframe, cleans up, and the next run gets a fresh iframe", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const stuck = host.run(REQUEST);
    await tick();
    env.fire(500);
    expect(await stuck).toMatchObject({ ok: false, code: "timeout" });
    expect(env.frames[0].destroyed).toBe(true);
    expect(env.handlers.size).toBe(0);
    expect(env.timers.size).toBe(0);

    const next = host.run(REQUEST);
    await tick();
    expect(env.frames.length).toBe(2);
    const [oldFrame, newFrame] = env.frames;
    // A late message from the old iframe, even carrying the id of the new run, cannot touch it.
    env.emit({ source: oldFrame.source, origin: "null", data: done("run-2") });
    expect(env.handlers.size).toBe(1);
    env.emit({ source: newFrame.source, origin: "null", data: done("run-2") });
    expect((await next).ok).toBe(true);
  });

  it("survives repeated timeout and retry cycles without leaking listeners, timers or frames", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    for (let i = 0; i < 5; i++) {
      const run = host.run(REQUEST);
      await tick();
      env.fire(500);
      expect(await run).toMatchObject({ code: "timeout" });
    }
    expect(env.frames.length).toBe(5);
    expect(env.frames.every((f) => f.destroyed)).toBe(true);
    expect(env.handlers.size).toBe(0);
    expect(env.timers.size).toBe(0);
  });

  it("queues overlapping runs; each promise gets its own result", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const entriesA = [{ step: 1, id: "A", ds: "array", op: "initialize", values: [1] }];
    const entriesB = [{ step: 1, id: "B", ds: "array", op: "initialize", values: [2] }];
    const first = host.run(REQUEST);
    const second = host.run(REQUEST);
    await tick();
    const [frame] = env.frames;
    expect(frame.posted.length).toBe(1);
    env.emit({ source: frame.source, origin: "null", data: done("run-1", entriesA) });
    const a = await first;
    await tick();
    expect(frame.posted.length).toBe(2);
    expect(frame.posted[1].id).toBe("run-2");
    env.emit({ source: frame.source, origin: "null", data: done("run-2", entriesB) });
    const b = await second;
    expect(a.ok && a.entries[0]).toMatchObject({ id: "A" });
    expect(b.ok && b.entries[0]).toMatchObject({ id: "B" });
  });

  it("rejects bad requests before any frame exists", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(await host.run({ code: "", inputs: {} })).toMatchObject({ code: "invalid_input" });
    expect(await host.run({ code: "x", inputs: [] as unknown as Record<string, unknown> })).toMatchObject({ code: "invalid_input" });
    expect(await host.run({ code: "x", inputs: circular })).toMatchObject({ code: "invalid_input" });
    expect(await host.run({ code: "x".repeat(30_000), inputs: {} })).toMatchObject({ code: "invalid_input" });
    expect(env.frames.length).toBe(0);
  });

  it("clamps the timeout", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const run = host.run({ code: "x", inputs: {}, timeoutMs: 5 });
    await tick();
    expect([...env.timers.values()].some((t) => t.ms === 100)).toBe(true);
    env.fire(100);
    expect(await run).toMatchObject({ code: "timeout" });
  });

  it("reports a frame that fails to load, destroys it and recovers on the next run", async () => {
    const env = makeEnv((frame, index) => {
      if (index === 0) frame.ready = Promise.reject(new Error("load failed"));
    });
    const host = createForgeHost(env.deps);
    expect(await host.run(REQUEST)).toMatchObject({ ok: false, code: "sandbox" });
    expect(env.frames[0].destroyed).toBe(true);
    const next = host.run(REQUEST);
    await tick();
    expect(env.frames.length).toBe(2);
    env.emit({ source: env.frames[1].source, origin: "null", data: done("run-1") });
    expect((await next).ok).toBe(true);
  });

  it("a frame that never loads cannot hang a run", async () => {
    const env = makeEnv((frame) => {
      frame.ready = new Promise<void>(() => undefined);
    });
    const host = createForgeHost(env.deps);
    const run = host.run(REQUEST);
    await tick();
    env.fire(FRAME_BOOT_MS);
    expect(await run).toMatchObject({ ok: false, code: "sandbox" });
    expect(env.frames[0].destroyed).toBe(true);
    expect(env.timers.size).toBe(0);
  });

  it("a failing post ends the run with a sandbox error and cleans up", async () => {
    const env = makeEnv((frame) => {
      frame.postFails = true;
    });
    const host = createForgeHost(env.deps);
    expect(await host.run(REQUEST)).toMatchObject({ ok: false, code: "sandbox" });
    expect(env.frames[0].destroyed).toBe(true);
    expect(env.handlers.size).toBe(0);
    expect(env.timers.size).toBe(0);
  });

  it("dispose ends a pending run, destroys the frame and refuses new runs", async () => {
    const env = makeEnv();
    const host = createForgeHost(env.deps);
    const run = host.run(REQUEST);
    await tick();
    host.dispose();
    expect(await run).toMatchObject({ ok: false, code: "sandbox" });
    expect(env.frames[0].destroyed).toBe(true);
    expect(env.handlers.size).toBe(0);
    expect(await host.run(REQUEST)).toMatchObject({ ok: false, code: "sandbox" });
  });
});
