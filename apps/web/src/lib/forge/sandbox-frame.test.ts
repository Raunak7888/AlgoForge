/* R4-MANAGED: static properties of the sandbox page, the worker harness and the iframe bootstrap (both run with fakes).
 * Real CSP enforcement, the blob Worker and network blocking need a browser: manual checks. */
import { describe, expect, it, vi } from "vitest";
import { buildOpTable, RECORDER_RUNTIME_SOURCE } from "@algoforge/visualizer-core";
import { loadRuntime } from "@algoforge/visualizer-core/src/forge/run-local";
import {
  buildFrameBootstrap,
  buildSandboxDocument,
  buildWorkerHarness,
  createSandboxFrame,
  FORGE_FRAME_CSP,
  FORGE_FRAME_SANDBOX,
} from "./sandbox-frame";

describe("sandbox page", () => {
  const doc = buildSandboxDocument("http://localhost");

  it("uses exactly the baseline CSP, as the first element of <head>", () => {
    expect(FORGE_FRAME_CSP).toBe("default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'");
    expect(doc.startsWith('<!doctype html><html><head><meta http-equiv="Content-Security-Policy"')).toBe(true);
    expect(doc).toContain(`content="${FORGE_FRAME_CSP}"`);
  });

  it("embeds the runtime without any early script end", () => {
    expect((doc.match(/<\/script/gi) ?? []).length).toBe(1);
    expect(doc).not.toContain("allow-same-origin");
  });

  it("builds a hidden iframe whose sandbox is only allow-scripts, with an srcdoc", () => {
    const frame = createSandboxFrame(document);
    expect(FORGE_FRAME_SANDBOX).toBe("allow-scripts");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect((frame.getAttribute("sandbox") ?? "").split(/\s+/)).not.toContain("allow-same-origin");
    expect(frame.hidden).toBe(true);
    expect(frame.style.display).toBe("none");
    expect(frame.srcdoc).toContain(FORGE_FRAME_CSP);
    expect(frame.getAttribute("src")).toBeNull();
    expect(frame.isConnected).toBe(false);
  });

  it("the bootstrap touches no application state", () => {
    expect(buildFrameBootstrap("http://localhost")).not.toMatch(/localStorage|sessionStorage|cookie|parent\.document|top\.|fetch\(|XMLHttpRequest|WebSocket/);
  });
});

describe("worker harness", () => {
  function harness() {
    const posted: unknown[] = [];
    const fakeSelf = {
      postMessage: (message: unknown) => {
        posted.push(message);
      },
      onmessage: null as ((event: { data: unknown }) => void) | null,
    };
    new Function("self", "rt", buildWorkerHarness())(fakeSelf, loadRuntime());
    return { posted, fakeSelf };
  }
  const table = buildOpTable();

  it("ignores messages without a nonce and code", () => {
    const { posted, fakeSelf } = harness();
    fakeSelf.onmessage?.({ data: { code: "viz.array('A', [1])" } });
    fakeSelf.onmessage?.({ data: null });
    fakeSelf.onmessage?.({ data: { nonce: 5, code: "x" } });
    expect(posted).toEqual([]);
  });

  it("runs the code once and answers with the nonce", () => {
    const { posted, fakeSelf } = harness();
    fakeSelf.onmessage?.({ data: { nonce: "n1", code: 'viz.array("A", [1]);', inputs: {}, opTable: table } });
    fakeSelf.onmessage?.({ data: { nonce: "n2", code: 'viz.array("B", [2]);', inputs: {}, opTable: table } });
    expect(posted.length).toBe(1);
    expect(posted[0]).toMatchObject({ nonce: "n1", type: "done", stepCount: 1 });
  });

  it("reports errors with a code and the same nonce", () => {
    const { posted, fakeSelf } = harness();
    fakeSelf.onmessage?.({ data: { nonce: "n1", code: 'throw new Error("boom");', inputs: {}, opTable: table } });
    expect(posted[0]).toMatchObject({ nonce: "n1", type: "error", code: "runtime" });
    expect((posted[0] as { message: string }).message).toMatch(/boom/);
  });
});

describe("iframe bootstrap", () => {
  type Listener = (event: { source: unknown; origin: string; data: unknown }) => void;
  class FakeWorker {
    static all: FakeWorker[] = [];
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onmessageerror: ((event: unknown) => void) | null = null;
    posted: unknown[] = [];
    terminated = false;
    constructor(readonly url: string) {
      FakeWorker.all.push(this);
    }
    postMessage(message: unknown) {
      this.posted.push(message);
    }
    terminate() {
      this.terminated = true;
    }
  }
  class FakeBlob {
    static last: FakeBlob | null = null;
    constructor(readonly parts: unknown[]) {
      FakeBlob.last = this;
    }
  }

  const ORIGIN = "http://localhost";
  const request = { id: "run-1", code: 'viz.array("A", [1]);', inputs: {}, opTable: buildOpTable() };

  function boot() {
    FakeWorker.all = [];
    FakeBlob.last = null;
    const parent = { postMessage: vi.fn() };
    let listener: Listener | null = null;
    const win = {
      parent,
      addEventListener: (type: string, fn: Listener) => {
        if (type === "message") listener = fn;
      },
    };
    const url = { createObjectURL: vi.fn(() => "blob:fake"), revokeObjectURL: vi.fn() };
    new Function("window", "Blob", "URL", "Worker", "crypto", buildFrameBootstrap(ORIGIN))(win, FakeBlob, url, FakeWorker, globalThis.crypto);
    return { parent, url, send: (event: Parameters<Listener>[0]) => listener?.(event) };
  }

  it("ignores requests from other windows and other origins", () => {
    const env = boot();
    env.send({ source: {}, origin: ORIGIN, data: request });
    env.send({ source: env.parent, origin: "https://evil.example", data: request });
    expect(FakeWorker.all.length).toBe(0);
  });

  it("starts a worker from a blob that contains the runtime, and passes a nonce with the request", () => {
    const env = boot();
    env.send({ source: env.parent, origin: ORIGIN, data: request });
    expect(FakeWorker.all.length).toBe(1);
    expect((FakeBlob.last?.parts ?? []).join("")).toContain(RECORDER_RUNTIME_SOURCE);
    const message = FakeWorker.all[0].posted[0] as { nonce: string; code: string };
    expect(message.nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(message.code).toBe(request.code);
  });

  it("answers the parent only for a worker message carrying the nonce, then cleans the worker up", () => {
    const env = boot();
    env.send({ source: env.parent, origin: ORIGIN, data: request });
    const worker = FakeWorker.all[0];
    const nonce = (worker.posted[0] as { nonce: string }).nonce;
    const entries = [{ step: 1, id: "A", ds: "array", op: "initialize", values: [1] }];
    worker.onmessage?.({ data: { type: "done", entries } }); // forged: no nonce
    worker.onmessage?.({ data: { nonce: "guess", type: "done", entries } }); // forged: wrong nonce
    expect(env.parent.postMessage).not.toHaveBeenCalled();
    worker.onmessage?.({ data: { nonce, type: "done", entries } });
    expect(env.parent.postMessage).toHaveBeenCalledTimes(1);
    expect(env.parent.postMessage).toHaveBeenCalledWith({ id: "run-1", type: "done", entries }, ORIGIN);
    expect(worker.terminated).toBe(true);
    expect(env.url.revokeObjectURL).toHaveBeenCalledWith("blob:fake");
  });

  it("forwards worker errors with the run id", () => {
    const env = boot();
    env.send({ source: env.parent, origin: ORIGIN, data: request });
    const worker = FakeWorker.all[0];
    const nonce = (worker.posted[0] as { nonce: string }).nonce;
    worker.onmessage?.({ data: { nonce, type: "error", code: "limit", message: "too many" } });
    expect(env.parent.postMessage).toHaveBeenCalledWith({ id: "run-1", type: "error", code: "limit", message: "too many" }, ORIGIN);
    expect(worker.terminated).toBe(true);
  });

  it("answers a broken request with a protocol error and starts nothing", () => {
    const env = boot();
    env.send({ source: env.parent, origin: ORIGIN, data: { id: "run-1", code: 5 } });
    expect(FakeWorker.all.length).toBe(0);
    expect(env.parent.postMessage).toHaveBeenCalledWith(expect.objectContaining({ id: "run-1", type: "error", code: "protocol" }), ORIGIN);
  });

  it("a new request replaces an unfinished one", () => {
    const env = boot();
    env.send({ source: env.parent, origin: ORIGIN, data: request });
    env.send({ source: env.parent, origin: ORIGIN, data: { ...request, id: "run-2" } });
    expect(FakeWorker.all.length).toBe(2);
    expect(FakeWorker.all[0].terminated).toBe(true);
    // the old worker can no longer answer
    const old = FakeWorker.all[0];
    const nonce = (old.posted[0] as { nonce: string }).nonce;
    old.onmessage?.({ data: { nonce, type: "done", entries: [] } });
    expect(env.parent.postMessage).not.toHaveBeenCalled();
  });

  it("reports a worker that cannot start", () => {
    FakeWorker.all = [];
    const parent = { postMessage: vi.fn() };
    let listener: Listener | null = null;
    const win = {
      parent,
      addEventListener: (type: string, fn: Listener) => {
        if (type === "message") listener = fn;
      },
    };
    class BrokenWorker {
      constructor() {
        throw new Error("blocked");
      }
    }
    const url = { createObjectURL: vi.fn(() => "blob:fake"), revokeObjectURL: vi.fn() };
    new Function("window", "Blob", "URL", "Worker", "crypto", buildFrameBootstrap(ORIGIN))(win, FakeBlob, url, BrokenWorker, globalThis.crypto);
    (listener as Listener | null)?.({ source: parent, origin: ORIGIN, data: request });
    expect(parent.postMessage).toHaveBeenCalledWith(expect.objectContaining({ id: "run-1", type: "error", code: "sandbox" }), ORIGIN);
    expect(url.revokeObjectURL).toHaveBeenCalledWith("blob:fake");
  });
});
