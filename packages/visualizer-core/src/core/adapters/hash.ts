import { COMPLEXITY } from "../../hash/complexity";
import { applyOp } from "../../hash/hashEngine";
import { DEFAULT_CAPACITY } from "../../hash/hashing";
import { createTable } from "../../hash/tableModel";
import type { Parsed } from "../../core/validate";
import type { HashOp, Kind, KV, TableState } from "../../hash/types";
import { coerceHashInit } from "../../hash/validate";
import type { RawOp } from "../types";
import { isRecord, makeAdapter, type NormalizeResult } from "./make";

const isKeyValue = (e: unknown): e is { key: unknown; value: unknown } => isRecord(e) && Object.keys(e).length === 2 && "key" in e && "value" in e;

/** Map: [[key, value], ...] or { key: value }. Set: [key, ...]. The engine's own [{ key, value }] form is still accepted for maps. */
function hashEntries(kind: Kind, entries: unknown): Parsed<KV[]> {
    if (kind === "map" && Array.isArray(entries) && entries.length > 0 && entries.every(isKeyValue)) {
        return coerceHashInit(kind, entries.map((e) => [e.key, e.value]));
    }
    return coerceHashInit(kind, entries);
}

function normalizeHashOp(op: RawOp, state: TableState): NormalizeResult {
    if (op.type !== "initialize") return { ok: true, op };
    const r = hashEntries(state.kind, op.entries);
    return r.ok ? { ok: true, op: { ...op, entries: r.value } } : { ok: false, error: r.error };
}

export const hashAdapter = makeAdapter<TableState, HashOp>("hash", { single: [], pair: null }, COMPLEXITY, (s, op) => applyOp(s, op), normalizeHashOp);
export const createHash = (kind: Kind): TableState => createTable(kind, DEFAULT_CAPACITY, []);
