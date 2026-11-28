import { COMPLEXITY } from "../../graph/complexity";
import { applyOp } from "../../graph/engine";
import { DEFAULT_PROPS, emptyGraph } from "../../graph/model";
import type { GraphOp, GraphState } from "../../graph/types";
import { coerceGraphInit } from "../../graph/validate";
import type { RawOp } from "../types";
import { isRecord, makeAdapter, type NormalizeResult } from "./make";

/**
 * Friendly `initialize` input: edges as [from, to, weight?] or { from, to, weight? } (0-based vertex positions).
 * The checks are those of graph/validate.ts; a malformed shape is a rejected operation, never a throw.
 */
function normalizeGraphOp(op: RawOp): NormalizeResult {
    if (op.type === "initialize") {
        const r = coerceGraphInit(op.data);
        return r.ok ? { ok: true, op: { ...op, data: r.value } } : { ok: false, error: r.error };
    }
    // The engine reads Object.entries(props), which throws for null: reject it instead.
    if (op.type === "setProps" && !isRecord(op.props)) return { ok: false, error: 'props must be an object such as {"weighted": true}.' };
    return { ok: true, op };
}

export const graphAdapter = makeAdapter<GraphState, GraphOp>("graph", { single: ["graph"], pair: ["graph1", "graph2"] }, COMPLEXITY, (s, op, self) => applyOp(s, op, self), normalizeGraphOp);
export const createGraph = (): GraphState => emptyGraph(DEFAULT_PROPS);
