/* R4-MANAGED: independent check of recorded entries. The host never trusts what comes back from the sandbox. */
import { FORGE_LIMITS } from "./limits";
import type { ForgeEntry } from "./types";

const ID_RE = /^[A-Za-z][A-Za-z0-9_-]{0,15}$/;
const MAX_STEP = 1_000_000;
const RESERVED = new Set(["msg", "dsname", "operationname", "operation"]);

export type ForgeEntriesCheck = { ok: true; entries: ForgeEntry[]; stepCount: number } | { ok: false; message: string };

function isRecord(v: unknown): v is Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function isJsonValue(v: unknown, depth: number, budget: { n: number }): boolean {
  budget.n += 1;
  if (budget.n > 200_000 || depth > FORGE_LIMITS.argDepth) return false;
  if (v === null || typeof v === "string" || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) if (!isJsonValue(v[i], depth + 1, budget)) return false;
    return true;
  }
  if (isRecord(v)) {
    for (const key of Object.keys(v)) if (!isJsonValue(v[key], depth + 1, budget)) return false;
    return true;
  }
  return false;
}

export function validateForgeEntries(value: unknown): ForgeEntriesCheck {
  const bad = (message: string): ForgeEntriesCheck => ({ ok: false, message });
  if (!Array.isArray(value)) return bad("The entries must be a list.");
  if (value.length === 0) return bad("There are no entries.");
  if (value.length > FORGE_LIMITS.operations) return bad(`There are ${value.length} entries; the limit is ${FORGE_LIMITS.operations}.`);

  const seenIds = new Set<string>();
  const budget = { n: 0 };
  let lastStep = 0;
  let steps = 0;
  let stepOps = 0;

  for (let i = 0; i < value.length; i++) {
    const e: unknown = value[i];
    if (!isRecord(e)) return bad(`Entry ${i} is not an object.`);
    const step = e.step;
    if (typeof step !== "number" || !Number.isInteger(step) || step < 1 || step > MAX_STEP) return bad(`Entry ${i} has an invalid step.`);
    if (step < lastStep) return bad(`Entry ${i} goes back to an earlier step.`);
    if (step !== lastStep) {
      steps += 1;
      stepOps = 0;
      lastStep = step;
      if (steps > FORGE_LIMITS.steps) return bad(`There are more than ${FORGE_LIMITS.steps} steps.`);
    }
    const keys = Object.keys(e);
    if (keys.includes("message")) {
      if (keys.length !== 2 || typeof e.message !== "string") return bad(`Entry ${i} is a malformed message.`);
      if (e.message.length > FORGE_LIMITS.messageChars) return bad(`Entry ${i}: a message can have at most ${FORGE_LIMITS.messageChars} characters.`);
      continue;
    }
    const id = e.id;
    if (typeof id !== "string" || !ID_RE.test(id)) return bad(`Entry ${i} has an invalid id.`);
    if (typeof e.op !== "string" || e.op === "") return bad(`Entry ${i} has no operation.`);
    if (e.ds !== undefined && (typeof e.ds !== "string" || e.ds === "")) return bad(`Entry ${i} has an invalid ds.`);
    if (!seenIds.has(id)) {
      if (typeof e.ds !== "string") return bad(`Entry ${i}: "${id}" is used before it is created (its first entry needs ds).`);
      if (seenIds.size >= FORGE_LIMITS.instances) return bad(`More than ${FORGE_LIMITS.instances} structures.`);
      seenIds.add(id);
    }
    stepOps += 1;
    if (stepOps > FORGE_LIMITS.operationsPerStep) return bad(`Step ${step} has more than ${FORGE_LIMITS.operationsPerStep} operations.`);
    for (const key of keys) {
      if (key === "step" || key === "id" || key === "ds" || key === "op") continue;
      if (RESERVED.has(key)) return bad(`Entry ${i} uses the reserved key "${key}".`);
      if (!isJsonValue(e[key], 0, budget)) return bad(`Entry ${i}: the value of "${key}" is not plain data.`);
    }
  }
  if (JSON.stringify(value, null, 2).length > FORGE_LIMITS.scriptChars) return bad(`The recorded script is larger than ${FORGE_LIMITS.scriptChars} characters.`);
  return { ok: true, entries: value as ForgeEntry[], stepCount: steps };
}
