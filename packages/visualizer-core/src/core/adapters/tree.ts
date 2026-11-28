import { COMPLEXITY } from "../../tree/complexity";
import { applyOp } from "../../tree/engine";
import { emptyTree } from "../../tree/model";
import type { Parsed } from "../../core/validate";
import type { InitSpec, TreeOp, TreeState, TreeType } from "../../tree/types";
import { coerceTreeInit } from "../../tree/validate";
import type { RawOp } from "../types";
import { isRecord, makeAdapter, type NormalizeResult } from "./make";

/** A list of values, or a nested { value, left, right } shape. The engine's own { kind: "values" | "shape" } form is still accepted. */
function treeInit(data: unknown): Parsed<InitSpec> {
    if (isRecord(data) && data.kind === "values") {
        return Array.isArray(data.values) ? coerceTreeInit(data.values) : { ok: false, error: '"values" must be an array of strings, numbers, booleans or null.' };
    }
    if (isRecord(data) && data.kind === "shape") {
        const root = data.root ?? null;
        if (root === null) return coerceTreeInit(null);
        return isRecord(root) ? coerceTreeInit(root) : { ok: false, error: '"root" must be an object like {"value": 1} or null.' };
    }
    return coerceTreeInit(data);
}

function normalizeTreeOp(op: RawOp): NormalizeResult {
    if (op.type !== "initialize") return { ok: true, op };
    const r = treeInit(op.data);
    return r.ok ? { ok: true, op: { ...op, data: r.value } } : { ok: false, error: r.error };
}

export const treeAdapter = makeAdapter<TreeState, TreeOp>("tree", { single: ["tree"], pair: ["tree1", "tree2"] }, COMPLEXITY, (s, op, self) => applyOp(s, op, self), normalizeTreeOp);
export const createTree = (type: TreeType): TreeState => emptyTree(type);
