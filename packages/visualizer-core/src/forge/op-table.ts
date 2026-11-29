/* R4-MANAGED: the operation table, built from the real registry (no second registry). */
import { findDsType, opsOf } from "../core/registry";
import type { ForgeOpTable } from "./types";

/** viz.<method> registration names. Aliases (for example "list" -> "linkedlist") resolve through findDsType. */
const METHODS = ["array", "stack", "queue", "list", "tree", "bst", "map", "set", "graph"] as const;

function resolveRegistrations(): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const method of METHODS) {
    const type = findDsType(method);
    if (!type) throw new Error(`forge: "${method}" is not a registered data structure.`);
    out[method] = type.name;
  }
  return out;
}

/** { array: "array", list: "linkedlist", ... } */
export const FORGE_REGISTRATIONS: Readonly<Record<string, string>> = resolveRegistrations();

/**
 * { dsCanonical: { opName: [argument names in the order the engine expects] } }
 * Only non-reference arguments: the structure reference (arr, list, graph...) is filled in by the compiler.
 */
export function buildOpTable(): ForgeOpTable {
  const table: Record<string, Record<string, string[]>> = {};
  for (const canonical of new Set(Object.values(FORGE_REGISTRATIONS))) {
    const type = findDsType(canonical);
    if (!type) throw new Error(`forge: "${canonical}" is not a registered data structure.`);
    const ops: Record<string, string[]> = {};
    for (const [name, meta] of Object.entries(opsOf(type))) ops[name] = meta.args.filter((a) => !a.ref).map((a) => a.name);
    table[type.name] = ops;
  }
  return table;
}
