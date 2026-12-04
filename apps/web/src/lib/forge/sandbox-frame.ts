/* R4-MANAGED: the sandbox page. A hidden <iframe sandbox="allow-scripts" srcdoc=...> with its own CSP; inside it, a Web Worker
 * created from a Blob runs the user's code. The Worker keeps endless loops off the page thread; the opaque origin (no
 * allow-same-origin) keeps cookies, storage and the parent DOM out of reach; connect-src 'none' blocks every network request.
 *
 * Message protocol
 *   parent -> iframe   { id, code, inputs, opTable }
 *   iframe -> parent   { id, type: "done", entries }  |  { id, type: "error", message, code? }
 * Inside the iframe, a per-run random nonce travels with the worker messages, so user code (which can call postMessage itself)
 * cannot forge a result. The parent re-validates everything it receives anyway. */
import { RECORDER_RUNTIME_SOURCE } from "@algoforge/visualizer-core";

/** The CSP baseline. 'unsafe-eval' is required by new Function in the Worker; the Worker inherits this policy. */
export const FORGE_FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'";
/** Only allow-scripts. Never allow-same-origin. */
export const FORGE_FRAME_SANDBOX = "allow-scripts";

/* Worker side. Free variables: self, rt (the runtime exports). */
const WORKER_HARNESS = String.raw`
var post = self.postMessage.bind(self);
var started = false;
self.onmessage = function (event) {
  if (started) return;
  var d = event.data;
  if (d === null || typeof d !== "object" || typeof d.nonce !== "string" || typeof d.code !== "string") return;
  started = true;
  var nonce = d.nonce;
  var result = rt.runForgeCode(d.opTable, d.code, d.inputs);
  var reply = result.ok
    ? { nonce: nonce, type: "done", entries: result.entries, stepCount: result.stepCount }
    : { nonce: nonce, type: "error", code: result.code, message: result.message };
  try {
    post(reply);
  } catch (e) {
    post({ nonce: nonce, type: "error", code: "sandbox", message: "The result could not be sent back." });
  }
};
`;

/* Iframe side. Free variables: window, Blob, URL, Worker, crypto. */
const FRAME_BOOTSTRAP = String.raw`
(function () {
  "use strict";
  var RUNTIME = __RUNTIME__;
  var HARNESS = __HARNESS__;
  var PARENT_ORIGIN = __PARENT_ORIGIN__;
  var parentWindow = window.parent;
  var current = null;

  function randomNonce() {
    var bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    var out = "";
    for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    return out;
  }
  function clip(text) {
    var s = String(text);
    return s.length > 500 ? s.slice(0, 497) + "..." : s;
  }
  function send(message) {
    parentWindow.postMessage(message, PARENT_ORIGIN === "null" ? "*" : PARENT_ORIGIN);
  }
  function stop() {
    if (current === null) return;
    var run = current;
    current = null;
    try { run.worker.terminate(); } catch (e) {}
    try { URL.revokeObjectURL(run.url); } catch (e) {}
  }
  function fail(id, message, code) {
    stop();
    send({ id: id, type: "error", code: code, message: clip(message) });
  }
  function start(request) {
    var id = request.id;
    var nonce = randomNonce();
    var url;
    var worker;
    try {
      var blob = new Blob(['(function(){"use strict";var rt=', RUNTIME, "();\n", HARNESS, "\n})();"], { type: "text/javascript" });
      url = URL.createObjectURL(blob);
      worker = new Worker(url);
    } catch (e) {
      if (url) { try { URL.revokeObjectURL(url); } catch (e2) {} }
      fail(id, "The sandbox could not start its worker.", "sandbox");
      return;
    }
    var run = { id: id, nonce: nonce, worker: worker, url: url };
    current = run;
    worker.onmessage = function (event) {
      if (current !== run) return;
      var m = event.data;
      if (m === null || typeof m !== "object" || m.nonce !== nonce) return;
      if (m.type === "done" && Array.isArray(m.entries)) {
        var entries = m.entries;
        stop();
        send({ id: id, type: "done", entries: entries });
      } else if (m.type === "error" && typeof m.message === "string") {
        fail(id, m.message, typeof m.code === "string" ? m.code : "runtime");
      }
    };
    worker.onerror = function (event) {
      if (current !== run) return;
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      fail(id, "The sandbox worker stopped unexpectedly.", "sandbox");
    };
    worker.onmessageerror = function () {
      if (current !== run) return;
      fail(id, "The sandbox worker sent data that could not be read.", "sandbox");
    };
    worker.postMessage({ nonce: nonce, code: request.code, inputs: request.inputs, opTable: request.opTable });
  }

  window.addEventListener("message", function (event) {
    if (event.source !== parentWindow || event.origin !== PARENT_ORIGIN) return;
    var d = event.data;
    if (d === null || typeof d !== "object" || typeof d.id !== "string") return;
    if (typeof d.code !== "string" || d.inputs === null || typeof d.inputs !== "object" || d.opTable === null || typeof d.opTable !== "object") {
      fail(d.id, "The sandbox received an invalid request.", "protocol");
      return;
    }
    stop();
    start(d);
  });
})();
`;

/** Embeds a string as a JavaScript string literal that is safe inside an HTML script element. */
const embed = (text: string): string => JSON.stringify(text).replace(/</g, "\\u003c");

export function buildWorkerHarness(): string {
  return WORKER_HARNESS;
}

export function buildFrameBootstrap(parentOrigin: string): string {
  return FRAME_BOOTSTRAP.replace("__RUNTIME__", () => embed(RECORDER_RUNTIME_SOURCE))
    .replace("__HARNESS__", () => embed(WORKER_HARNESS))
    .replace("__PARENT_ORIGIN__", () => embed(parentOrigin));
}

/** The complete srcdoc. The CSP meta element comes first in <head>. */
export function buildSandboxDocument(parentOrigin: string): string {
  return (
    '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="' +
    FORGE_FRAME_CSP +
    '"><meta charset="utf-8"><title>forge-sandbox</title></head><body><script>' +
    buildFrameBootstrap(parentOrigin) +
    "</script></body></html>"
  );
}

/** A hidden, sandboxed iframe (not yet attached). */
export function createSandboxFrame(doc: Document = document): HTMLIFrameElement {
  const frame = doc.createElement("iframe");
  frame.setAttribute("sandbox", FORGE_FRAME_SANDBOX);
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("tabindex", "-1");
  frame.title = "ForgeCode sandbox";
  frame.hidden = true;
  frame.style.display = "none";
  frame.srcdoc = buildSandboxDocument(doc.defaultView?.location.origin ?? "null");
  return frame;
}
