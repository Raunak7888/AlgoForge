/* R4-MANAGED: browser host for ForgeCode. runForge() runs code in the sandboxed iframe + worker and returns structured results.
 *
 *  - One run at a time (a queue); every run has its own id, its own listener and its own timer, all removed when it ends.
 *  - A reply counts only if event.source is the exact iframe window of THIS run and event.origin is "null".
 *  - A timeout (default 3000 ms, started when the run is posted) removes the iframe entirely; the next run gets a fresh one.
 *  - Results are validated again here: nothing coming out of the sandbox is trusted.
 * createForgeHost(deps) is the whole logic with injectable browser parts, so it is unit-tested without a browser. */
import {
  buildOpTable,
  FORGE_LIMITS,
  validateForgeEntries,
  type ForgeError,
  type ForgeErrorCode,
  type ForgeFrameRequest,
  type ForgeOpTable,
  type ForgeRunRequest,
  type ForgeRunResult,
} from "@algoforge/visualizer-core";
import { createSandboxFrame } from "./sandbox-frame";

export const DEFAULT_TIMEOUT_MS = 3_000;
export const MIN_TIMEOUT_MS = 100;
export const MAX_TIMEOUT_MS = 10_000;
/** A frame that never loads cannot hang a run. */
export const FRAME_BOOT_MS = 2_000;

const FRAME_ERROR_CODES: ReadonlySet<string> = new Set(["limit", "runtime", "operation", "sandbox", "empty", "invalid_input", "protocol"]);

export interface ForgeFrameHandle {
  /** Settles when the frame can receive a run; rejects if it failed to load. */
  readonly ready: Promise<void>;
  /** The window replies must come from. */
  readonly source: unknown;
  post(message: ForgeFrameRequest): void;
  destroy(): void;
}

export interface ForgeMessageEventLike {
  source: unknown;
  origin: string;
  data: unknown;
}

export interface ForgeHostDeps {
  createFrame(): ForgeFrameHandle;
  listen(handler: (event: ForgeMessageEventLike) => void): () => void;
  setTimer(callback: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  newId(): string;
  opTable(): ForgeOpTable;
}

export interface ForgeHost {
  run(request: ForgeRunRequest): Promise<ForgeRunResult>;
  dispose(): void;
}

const clip = (text: string, max: number = FORGE_LIMITS.errorChars): string => (text.length > max ? `${text.slice(0, max - 3)}...` : text);
const fail = (code: ForgeErrorCode, message: string): ForgeError => ({ ok: false, code, message: clip(message) });
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

type Checked = { ok: true; code: string; inputs: Record<string, unknown>; timeoutMs: number } | ForgeError;

function checkRequest(request: ForgeRunRequest): Checked {
  const code: unknown = request?.code;
  if (typeof code !== "string" || code.trim() === "") return fail("invalid_input", "There is no code to run.");
  if (code.length > FORGE_LIMITS.codeChars) return fail("invalid_input", `The code is ${code.length} characters; the limit is ${FORGE_LIMITS.codeChars}.`);
  const raw: unknown = request.inputs ?? {};
  if (!isRecord(raw)) return fail("invalid_input", "inputs must be an object, for example { arr: [5, 3, 8, 1] }.");
  let inputs: unknown;
  try {
    const text = JSON.stringify(raw);
    if (text.length > FORGE_LIMITS.inputsChars) return fail("invalid_input", `The inputs are larger than ${FORGE_LIMITS.inputsChars} characters.`);
    inputs = JSON.parse(text);
  } catch {
    return fail("invalid_input", "inputs must be plain data (numbers, text, booleans, null, arrays and objects) without circular references.");
  }
  if (!isRecord(inputs)) return fail("invalid_input", "inputs must be an object.");
  const t = request.timeoutMs;
  const timeoutMs = typeof t === "number" && Number.isFinite(t) ? Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.round(t))) : DEFAULT_TIMEOUT_MS;
  return { ok: true, code, inputs, timeoutMs };
}

type FrameResponse = { id: string; type: "done"; entries: unknown[] } | { id: string; type: "error"; code: ForgeErrorCode; message: string };

function parseResponse(data: unknown): FrameResponse | null {
  if (!isRecord(data) || typeof data.id !== "string") return null;
  if (data.type === "done") return Array.isArray(data.entries) ? { id: data.id, type: "done", entries: data.entries } : null;
  if (data.type === "error" && typeof data.message === "string") {
    const code = typeof data.code === "string" && FRAME_ERROR_CODES.has(data.code) ? (data.code as ForgeErrorCode) : "runtime";
    return { id: data.id, type: "error", code, message: clip(data.message) };
  }
  return null;
}

export function createForgeHost(deps: ForgeHostDeps): ForgeHost {
  let frame: ForgeFrameHandle | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  let disposed = false;
  let abortActive: (() => void) | null = null;

  const destroy = (target: ForgeFrameHandle) => {
    try {
      target.destroy();
    } catch {
      /* the frame is already gone */
    }
    if (frame === target) frame = null;
  };

  const waitReady = (target: ForgeFrameHandle): Promise<boolean> =>
    new Promise<boolean>((resolve) => {
      let done = false;
      let timer: unknown = null;
      const settle = (value: boolean) => {
        if (done) return;
        done = true;
        if (timer !== null) deps.clearTimer(timer);
        resolve(value);
      };
      timer = deps.setTimer(() => settle(false), FRAME_BOOT_MS);
      target.ready.then(
        () => settle(true),
        () => settle(false),
      );
    });

  async function execute(request: ForgeRunRequest): Promise<ForgeRunResult> {
    if (disposed) return fail("sandbox", "The sandbox was shut down.");
    const checked = checkRequest(request);
    if (!checked.ok) return checked;

    let target = frame;
    if (target === null) {
      try {
        target = deps.createFrame();
      } catch {
        return fail("sandbox", "The sandbox frame could not be created.");
      }
      frame = target;
    }
    const booted = await waitReady(target);
    if (!booted) {
      destroy(target);
      return fail("sandbox", "The sandbox did not start. Reload the page and try again.");
    }
    if (disposed) {
      destroy(target);
      return fail("sandbox", "The sandbox was shut down.");
    }
    const source = target.source;
    if (source === null || source === undefined) {
      destroy(target);
      return fail("sandbox", "The sandbox frame has no window.");
    }
    const frameHandle = target;

    return new Promise<ForgeRunResult>((resolve) => {
      const id = deps.newId();
      let settled = false;
      let timer: unknown = null;
      let stopListening: () => void = () => undefined;

      const finish = (result: ForgeRunResult, keepFrame: boolean) => {
        if (settled) return;
        settled = true;
        if (timer !== null) deps.clearTimer(timer);
        stopListening();
        abortActive = null;
        if (!keepFrame) destroy(frameHandle);
        resolve(result);
      };

      const handler = (event: ForgeMessageEventLike) => {
        if (settled) return;
        if (event.source !== source || event.origin !== "null") return; // not our iframe: ignore
        const data = event.data;
        if (isRecord(data) && typeof data.id === "string" && data.id !== id) return; // another or an old run: ignore
        const message = parseResponse(data);
        if (message === null) {
          finish(fail("protocol", "The sandbox sent a malformed message."), false);
          return;
        }
        if (message.type === "error") {
          finish(fail(message.code, message.message), message.code !== "sandbox" && message.code !== "protocol");
          return;
        }
        if (message.entries.length === 0) {
          finish(fail("empty", "The code did not record anything. Create a structure with viz.array(...) and call its methods."), true);
          return;
        }
        const check = validateForgeEntries(message.entries);
        if (!check.ok) {
          finish(fail("protocol", `The sandbox returned invalid data: ${check.message}`), false);
          return;
        }
        finish({ ok: true, entries: check.entries, stepCount: check.stepCount }, true);
      };

      abortActive = () => finish(fail("sandbox", "The sandbox was shut down."), false);
      stopListening = deps.listen(handler);
      timer = deps.setTimer(
        () => finish(fail("timeout", `Timed out after ${checked.timeoutMs} ms. Check the code for an endless loop.`), false),
        checked.timeoutMs,
      );
      try {
        frameHandle.post({ id, code: checked.code, inputs: checked.inputs, opTable: deps.opTable() });
      } catch {
        finish(fail("sandbox", "The request could not be sent to the sandbox."), false);
      }
    });
  }

  return {
    run(request) {
      const next = queue.then(() => execute(request)).catch((): ForgeRunResult => fail("sandbox", "The sandbox failed unexpectedly."));
      queue = next;
      return next;
    },
    dispose() {
      disposed = true;
      abortActive?.();
      if (frame) destroy(frame);
    },
  };
}

/* ---------- the real browser parts ---------- */

function createDomFrame(): ForgeFrameHandle {
  const iframe = createSandboxFrame(document);
  const ready = new Promise<void>((resolve, reject) => {
    iframe.addEventListener("load", () => resolve(), { once: true });
    iframe.addEventListener("error", () => reject(new Error("The sandbox frame failed to load.")), { once: true });
  });
  ready.catch(() => undefined);
  document.body.appendChild(iframe);
  return {
    ready,
    get source() {
      return iframe.contentWindow;
    },
    post(message) {
      const target = iframe.contentWindow;
      if (!target) throw new Error("The sandbox frame has no window.");
      target.postMessage(message, "*"); // an opaque-origin window can only be addressed with "*"; we hold the window reference
    },
    destroy() {
      iframe.remove();
    },
  };
}

function newRunId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function domDeps(): ForgeHostDeps {
  let table: ForgeOpTable | null = null;
  return {
    createFrame: createDomFrame,
    listen(handler) {
      const listener = (e: MessageEvent) => handler({ source: e.source, origin: e.origin, data: e.data });
      window.addEventListener("message", listener);
      return () => window.removeEventListener("message", listener);
    },
    setTimer: (callback, ms) => window.setTimeout(callback, ms),
    clearTimer: (handle) => window.clearTimeout(handle as number),
    newId: newRunId,
    opTable: () => (table ??= buildOpTable()),
  };
}

let host: ForgeHost | null = null;

/** Executes ForgeCode (a JavaScript function body) with the given inputs and returns the recorded entries or a structured error. */
export async function runForge({ code, inputs, timeoutMs = DEFAULT_TIMEOUT_MS }: ForgeRunRequest): Promise<ForgeRunResult> {
  if (typeof window === "undefined" || typeof document === "undefined") return fail("sandbox", "ForgeCode can only run in the browser.");
  host ??= createForgeHost(domDeps());
  return host.run({ code, inputs, timeoutMs });
}

/** Tears down the shared host (and its iframe). The next runForge call builds a new one. */
export function disposeForgeHost(): void {
  host?.dispose();
  host = null;
}
