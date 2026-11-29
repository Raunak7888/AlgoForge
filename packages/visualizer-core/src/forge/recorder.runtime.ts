/* R4-MANAGED: THE recorder implementation, as a plain JavaScript source string.
 *
 * The browser worker, the iframe harness and the Vitest helper all evaluate THIS string; nothing else
 * implements recording. The string is a function expression: evaluating it and calling it returns
 * { createRecorder, runForgeCode, ForgeLimitError, ForgeOpError }. Limits and the registration map are
 * injected as JSON at build time. The operation table arrives at run time (protocol message).
 *
 * Contract for ForgeCode authors: the recorder is write-only. Methods return undefined, so keep real data
 * structures in your own variables and mirror every change into viz.
 *
 * Rules of this file: no backticks and no dollar-brace sequences (it is a String.raw template),
 * no angle-bracket slash sequences (it is embedded in HTML), ES2022 only, no DOM, no Node.
 */
import { FORGE_LIMITS, type ForgeLimits } from "./limits";
import { FORGE_REGISTRATIONS } from "./op-table";

const RUNTIME_BODY = String.raw`
var L = FORGE_CONFIG.limits;
var REGISTRATIONS = FORGE_CONFIG.registrations;
var ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,15}$/;
var hasOwn = Object.prototype.hasOwnProperty;
var isArray = Array.isArray;
var keysOf = Object.keys;
var defineProp = Object.defineProperty;
var getProto = Object.getPrototypeOf;
var createObject = Object.create;
var freeze = Object.freeze;
var objectProto = Object.prototype;
var toJson = JSON.stringify;
var finite = Number.isFinite;
var ProxyCtor = Proxy;
var FunctionCtor = Function;
var ErrorBase = Error;
var PASSIVE = { then: 1, toJSON: 1, toString: 1, valueOf: 1, constructor: 1, inspect: 1, asymmetricMatch: 1 };
var CONSOLE_METHODS = ["log", "info", "warn", "error", "debug", "trace", "table", "dir", "group", "groupEnd", "time", "timeEnd"];

class ForgeLimitError extends ErrorBase {
  constructor(message) {
    super(message);
    this.name = "ForgeLimitError";
    this.forgeCode = "limit";
  }
}

class ForgeOpError extends ErrorBase {
  constructor(message, code) {
    super(message);
    this.name = "ForgeOpError";
    this.forgeCode = code || "operation";
  }
}

function put(target, key, value) {
  defineProp(target, key, { value: value, enumerable: true, writable: true, configurable: true });
}

function noop() {
  return undefined;
}

function clip(text, max) {
  var s = String(text);
  return s.length > max ? s.slice(0, max - 3) + "..." : s;
}

function argsOf(list) {
  var out = [];
  for (var i = 0; i < list.length; i++) out[i] = list[i];
  return out;
}

/* Small copy of closest() / didYouMean() from script/suggest.ts. */
function distance(a, b) {
  var m = a.length;
  var n = b.length;
  var prev = [];
  for (var j = 0; j <= n; j++) prev[j] = j;
  for (var i = 1; i <= m; i++) {
    var cur = [i];
    for (var k = 1; k <= n; k++) {
      cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

function closest(name, candidates) {
  var lower = name.toLowerCase();
  var best;
  var bestD = Infinity;
  for (var i = 0; i < candidates.length; i++) {
    if (candidates[i].toLowerCase() === lower) return candidates[i];
  }
  for (var j = 0; j < candidates.length; j++) {
    var d = distance(lower, candidates[j].toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = candidates[j];
    }
  }
  return best !== undefined && bestD <= Math.max(2, Math.floor(name.length / 3)) ? best : undefined;
}

function didYouMean(name, candidates) {
  var c = closest(name, candidates);
  return c !== undefined ? ' Did you mean "' + c + '"?' : "";
}

function reject(where, why) {
  throw new ForgeOpError(where + ": " + why, "operation");
}

/* Deep copy of one operation argument: plain data only, bounded, no cycles, no prototype tricks. */
function copyValue(value, where, depth, stack, budget) {
  budget.n = budget.n + 1;
  if (budget.n > L.argNodes) reject(where, "the value is too large (more than " + L.argNodes + " items).");
  var kind = typeof value;
  if (value === null || kind === "string" || kind === "boolean") return value;
  if (kind === "number") {
    if (!finite(value)) reject(where, String(value) + " cannot be recorded. Use a finite number.");
    return value;
  }
  if (kind === "undefined") reject(where, "undefined cannot be recorded. Use null for an empty value.");
  if (kind !== "object") reject(where, "a " + kind + " cannot be recorded. Pass strings, numbers, booleans, null, arrays and plain objects.");
  if (depth >= L.argDepth) reject(where, "the value is nested deeper than " + L.argDepth + " levels.");
  for (var s = 0; s < stack.length; s++) {
    if (stack[s] === value) reject(where, "the value refers to itself (circular).");
  }
  stack[stack.length] = value;
  var out;
  if (isArray(value)) {
    var length = value.length;
    if (length > L.argNodes) reject(where, "the list is too long (more than " + L.argNodes + " items).");
    out = [];
    for (var i = 0; i < length; i++) out[i] = copyValue(value[i], where, depth + 1, stack, budget);
  } else {
    var proto = getProto(value);
    if (proto !== objectProto && proto !== null) {
      reject(where, "only plain objects are supported (not Map, Set, Date or class instances). Convert them first, for example with Array.from or Object.fromEntries.");
    }
    out = {};
    var keys = keysOf(value);
    for (var j = 0; j < keys.length; j++) put(out, keys[j], copyValue(value[keys[j]], where, depth + 1, stack, budget));
  }
  stack.length = stack.length - 1;
  return out;
}

function unknownOp(struct, name) {
  var names = keysOf(struct.ops);
  var shown = clip(String(name), 64);
  var hint = didYouMean(shown, names);
  return new ForgeOpError("A " + struct.ds + ' ("' + struct.id + '") has no operation "' + shown + '".' + (hint !== "" ? hint : " Available operations: " + names.join(", ") + "."), "operation");
}

function describe(error) {
  try {
    if (error instanceof ForgeLimitError || error instanceof ForgeOpError) return error.message;
    if (error !== null && typeof error === "object" && typeof error.message === "string") {
      return (typeof error.name === "string" ? error.name + ": " : "") + error.message;
    }
    return "The code threw " + String(error);
  } catch (ignored) {
    return "The code threw an error.";
  }
}

function classify(error) {
  if (error instanceof ForgeLimitError) return "limit";
  if (error instanceof ForgeOpError) return error.forgeCode;
  return "runtime";
}

function makeConsole() {
  var c = {};
  for (var i = 0; i < CONSOLE_METHODS.length; i++) put(c, CONSOLE_METHODS[i], noop);
  return freeze(c);
}

function createRecorder(opTable) {
  if (opTable === null || typeof opTable !== "object") {
    throw new ForgeOpError("The runtime needs an operation table.", "sandbox");
  }
  var entries = [];
  var structures = {};
  var structureCount = 0;
  var step = 0;
  var stepsUsed = 0;
  var stepOps = 0;
  var pendingNew = false;
  var dirty = false;
  var scriptChars = 4;
  var failure = null;
  var sealed = false;

  /* The first recorder error is final: user code cannot catch it and carry on. */
  function fatal(error) {
    if (failure === null) failure = error;
    return failure;
  }

  function open() {
    if (failure !== null) throw failure;
    if (sealed) {
      throw new ForgeOpError("The run is finished. viz can no longer be used (for example from a timer or callback that runs later).", "operation");
    }
  }

  function guard(fn) {
    return function () {
      open();
      try {
        return fn.apply(undefined, arguments);
      } catch (error) {
        throw fatal(error);
      }
    };
  }

  /* Exact size this entry adds to JSON.stringify(entries, null, 2): its own text with every line indented two spaces. */
  function entrySize(entry) {
    var text = toJson(entry, null, 2);
    var lines = 1;
    for (var i = 0; i < text.length; i++) {
      if (text.charCodeAt(i) === 10) lines = lines + 1;
    }
    return text.length + 2 * lines;
  }

  /* One counter for operations and messages (the compiler counts both). Every check runs before anything changes. */
  function emit(isOp, make) {
    if (entries.length >= L.operations) {
      throw new ForgeLimitError("Too many recorded entries: one run can record at most " + L.operations + " operations and messages together. Record fewer operations, for example with a smaller input.");
    }
    var opening = pendingNew || step === 0;
    if (opening && stepsUsed >= L.steps) {
      throw new ForgeLimitError("Too many steps: the limit is " + L.steps + ". Call viz.step() less often or use a smaller input.");
    }
    if (!opening && isOp && stepOps >= L.operationsPerStep) {
      throw new ForgeLimitError("Step " + step + " has more than " + L.operationsPerStep + " operations. Call viz.step() to start a new step.");
    }
    var entry = make(opening ? step + 1 : step);
    var next = scriptChars + entrySize(entry) + (entries.length > 0 ? 2 : 0);
    if (next > L.scriptChars) {
      throw new ForgeLimitError("The recorded script is too large (the limit is " + L.scriptChars + " characters). Record fewer operations or smaller values.");
    }
    if (opening) {
      step = step + 1;
      stepsUsed = stepsUsed + 1;
      stepOps = 0;
      pendingNew = false;
    }
    if (isOp) stepOps = stepOps + 1;
    scriptChars = next;
    entries[entries.length] = entry;
    dirty = true;
  }

  /* Positional arguments -> named arguments, using the operation table. */
  function invoke(struct, opName, args) {
    if (!hasOwn.call(struct.ops, opName)) throw unknownOp(struct, opName);
    var names = struct.ops[opName];
    var label = struct.id + "." + opName;
    if (args.length > names.length) {
      throw new ForgeOpError(label + " takes " + (names.length === 0 ? "no arguments" : "at most " + names.length + " argument" + (names.length === 1 ? "" : "s") + " (" + names.join(", ") + ")") + " but got " + args.length + ".", "operation");
    }
    var named = [];
    for (var i = 0; i < args.length; i++) {
      var arg = args[i];
      if (arg === undefined) continue;
      if (names[i] === "value" && isArray(arg)) {
        throw new ForgeOpError(label + ": pass one value per call. Call " + label + " once for each item (a list in value would expand into several operations).", "operation");
      }
      named[named.length] = [names[i], copyValue(arg, label + "(" + names[i] + ")", 0, [], { n: 0 })];
    }
    var ds = struct.declared ? undefined : struct.ds;
    emit(true, function (stepNo) {
      var entry = {};
      put(entry, "step", stepNo);
      put(entry, "id", struct.id);
      if (ds !== undefined) put(entry, "ds", ds);
      put(entry, "op", opName);
      for (var j = 0; j < named.length; j++) put(entry, named[j][0], named[j][1]);
      return entry;
    });
    struct.declared = true;
  }

  function initialize(struct, method, args) {
    if (args.length > 2) {
      throw new ForgeOpError("viz." + method + " takes an id and optional initial data, for example viz." + method + '("A", values).', "operation");
    }
    var data = args[1];
    if (data === undefined) return;
    if (struct.ds === "graph") {
      if (data === null || typeof data !== "object" || isArray(data)) {
        throw new ForgeOpError('viz.graph needs { vertices, edges } as its second argument, for example viz.graph("G", { vertices: ["A", "B"], edges: [[0, 1]] }).', "operation");
      }
      var props = {};
      var any = false;
      var rest = {};
      var keys = keysOf(data);
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        if (key === "weighted" || key === "directed" || key === "connected") {
          if (typeof data[key] !== "boolean") throw new ForgeOpError("viz.graph: " + key + " must be true or false.", "operation");
          if (data[key] === true) {
            put(props, key, true);
            any = true;
          }
        } else {
          put(rest, key, data[key]);
        }
      }
      if (any) invoke(struct, "setProps", [props]);
      invoke(struct, "initialize", [rest]);
    } else {
      invoke(struct, "initialize", [data]);
    }
  }

  function makeStructProxy(struct) {
    var cache = {};
    var readOnly = function () {
      throw fatal(new ForgeOpError("A structure is read-only: call its operations instead of assigning properties.", "operation"));
    };
    var handler = {
      get: function (target, prop) {
        if (typeof prop !== "string") return undefined;
        if (hasOwn.call(struct.ops, prop)) {
          if (!hasOwn.call(cache, prop)) {
            defineProp(cache, prop, {
              value: guard(function () {
                invoke(struct, prop, argsOf(arguments));
              }),
              enumerable: true
            });
          }
          return cache[prop];
        }
        if (hasOwn.call(PASSIVE, prop)) return undefined;
        throw fatal(unknownOp(struct, prop));
      },
      has: function (target, prop) {
        return typeof prop === "string" && hasOwn.call(struct.ops, prop);
      },
      set: readOnly,
      defineProperty: readOnly,
      deleteProperty: readOnly
    };
    return new ProxyCtor(createObject(null), handler);
  }

  function register(method, args) {
    var canonical = REGISTRATIONS[method];
    var id = args[0];
    if (typeof id !== "string" || !ID_RE.test(id)) {
      throw new ForgeOpError("viz." + method + " needs an id as its first argument: a string that starts with a letter and uses only letters, digits, _ or - (at most 16 characters), for example viz." + method + '("A").', "operation");
    }
    var ops = hasOwn.call(opTable, canonical) ? opTable[canonical] : undefined;
    if (ops === undefined || ops === null || typeof ops !== "object") {
      throw new ForgeOpError('The runtime has no operations for "' + canonical + '".', "sandbox");
    }
    var struct = hasOwn.call(structures, id) ? structures[id] : undefined;
    if (struct !== undefined) {
      if (struct.ds !== canonical) {
        throw new ForgeOpError('"' + id + '" is already a ' + struct.ds + ", not a " + canonical + ". Use another id for the new structure.", "operation");
      }
    } else {
      if (structureCount >= L.instances) {
        throw new ForgeLimitError("A run can use at most " + L.instances + " structures.");
      }
      struct = { id: id, ds: canonical, ops: ops, declared: false, proxy: null };
      struct.proxy = makeStructProxy(struct);
      put(structures, id, struct);
      structureCount = structureCount + 1;
    }
    initialize(struct, method, args);
    return struct.proxy;
  }

  function makeRegistrar(method) {
    return guard(function () {
      return register(method, argsOf(arguments));
    });
  }

  var vizApi = {};
  var registrationMethods = keysOf(REGISTRATIONS);
  for (var r = 0; r < registrationMethods.length; r++) {
    put(vizApi, registrationMethods[r], makeRegistrar(registrationMethods[r]));
  }
  /* A new step starts with the next entry. Repeated calls collapse, so numbering never has gaps. */
  put(vizApi, "step", guard(function () {
    if (dirty) {
      pendingNew = true;
      dirty = false;
    }
  }));
  put(vizApi, "say", guard(function (text) {
    if (typeof text !== "string") {
      throw new ForgeOpError('viz.say needs text, for example viz.say("Swap the first two items").', "operation");
    }
    if (text.length > L.messageChars) {
      throw new ForgeLimitError("This message has " + text.length + " characters; a message can have at most " + L.messageChars + ". Shorten it.");
    }
    emit(false, function (stepNo) {
      var entry = {};
      put(entry, "step", stepNo);
      put(entry, "message", text);
      return entry;
    });
  }));
  var vizNames = registrationMethods.concat(["step", "say"]);
  var vizReadOnly = function () {
    throw fatal(new ForgeOpError("viz is read-only.", "operation"));
  };
  var viz = new ProxyCtor(vizApi, {
    get: function (target, prop) {
      if (typeof prop !== "string") return undefined;
      if (hasOwn.call(vizApi, prop)) return vizApi[prop];
      if (hasOwn.call(PASSIVE, prop)) return undefined;
      var shown = clip(String(prop), 64);
      var hint = didYouMean(shown, vizNames);
      throw fatal(new ForgeOpError('viz has no method "' + shown + '".' + (hint !== "" ? hint : " Use " + vizNames.join(", ") + "."), "operation"));
    },
    set: vizReadOnly,
    defineProperty: vizReadOnly,
    deleteProperty: vizReadOnly
  });

  return {
    viz: viz,
    finish: function () {
      if (failure !== null) throw failure;
      sealed = true;
      return entries;
    },
    failure: function () {
      return failure;
    },
    stepCount: function () {
      return stepsUsed;
    }
  };
}

/* Runs ForgeCode with viz, inputs and a silent console. Always returns a result object; never throws. */
function runForgeCode(opTable, code, inputs) {
  var recorder = null;
  try {
    if (typeof code !== "string") throw new ForgeOpError("The code must be text.", "invalid_input");
    recorder = createRecorder(opTable);
    var fn = new FunctionCtor("viz", "inputs", "console", code);
    var returned = fn(recorder.viz, inputs, makeConsole());
    if (returned !== null && (typeof returned === "object" || typeof returned === "function") && typeof returned.then === "function") {
      throw new ForgeOpError("ForgeCode must run synchronously: do not use await or return a promise.", "runtime");
    }
    var entries = recorder.finish();
    if (entries.length === 0) {
      return { ok: false, code: "empty", message: "The code did not record anything. Create a structure with viz.array(...) and call its methods." };
    }
    return { ok: true, entries: entries, stepCount: recorder.stepCount() };
  } catch (error) {
    var recorded = recorder !== null ? recorder.failure() : null;
    var err = recorded !== null ? recorded : error;
    return { ok: false, code: classify(err), message: clip(describe(err), L.errorChars) };
  }
}

return { createRecorder: createRecorder, runForgeCode: runForgeCode, ForgeLimitError: ForgeLimitError, ForgeOpError: ForgeOpError };
`;

/** Builds the runtime source. The default limits are FORGE_LIMITS; tests may inject others (same implementation). */
export function buildRecorderRuntimeSource(limits: ForgeLimits = FORGE_LIMITS): string {
  return [
    "(function () {",
    '"use strict";',
    "var FORGE_CONFIG = " + JSON.stringify({ limits, registrations: FORGE_REGISTRATIONS }) + ";",
    RUNTIME_BODY,
    "})",
  ].join("\n");
}

export const RECORDER_RUNTIME_SOURCE: string = buildRecorderRuntimeSource();
