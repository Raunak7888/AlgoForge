import { OP_ARGS } from "../opMeta.generated";
import type { AnyAdapter, AnyOutcome, ArgMeta, OpMeta, RawOp, Refs } from "../types";

type Family = AnyAdapter["family"];

/** Joins the generated argument metadata with each lab's complexity text. */
export function makeOps(family: Family, complexity: Readonly<Record<string, string>>, refs: Refs): Readonly<Record<string, OpMeta>> {
    const refNames = new Set<string>([...refs.single, ...(refs.pair ?? [])]);
    const ops: Record<string, OpMeta> = {};
    for (const [name, args] of Object.entries(OP_ARGS[family])) {
        const marked: ArgMeta[] = args.map((a) => (refNames.has(a.name) ? { ...a, optional: true, ref: true } : a));
        ops[name] = { name, args: marked, complexity: complexity[name] };
    }
    return ops;
}

type Apply<S, O> = (state: S, op: O, self: string) => AnyOutcome<S>;

/** The outcome of normalizing one raw operation: the operation to run, or why it cannot run. */
export type NormalizeResult = { readonly ok: true; readonly op: RawOp } | { readonly ok: false; readonly error: string };

/**
 * Turns the friendly argument shapes of a script into the shapes an engine takes.
 * Must never throw: malformed input is `{ ok: false, error }`, which becomes an ordinary rejected operation.
 * `state` is the structure's current state (the hash family needs it to tell a map from a set).
 */
export type NormalizeOp<S> = (op: RawOp, state: S) => NormalizeResult;

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Same shape as an engine's own rejection, so the compiler and the renderers treat it like any other rejected operation. */
function rejectOp<S>(family: Family, state: S, op: RawOp, error: string): AnyOutcome<S> {
    const base: AnyOutcome<S> = {
        ok: false,
        state,
        anim: { kind: "none" },
        error,
        explain: {
            ran: `${op.type}(...) (rejected)`,
            affected: "Nothing.",
            changed: error,
            unchanged: "Everything: the structure is exactly as before.",
        },
    };
    // Some labs carry more than the common outcome shape, and their renderers read it even on a rejection.
    if (family === "tree" || family === "linkedlist") return { ...base, steps: [] } as AnyOutcome<S>;
    if (family === "hash") return { ...base, trace: null } as AnyOutcome<S>;
    return base;
}

/**
 * Wraps a typed engine for the registry. The compiler has already checked the op against `ops`,
 * so the casts here only cross the typed/untyped boundary, they do not hide unchecked input.
 * `normalizeOp` (optional) runs first and turns friendly argument shapes into the engine's own.
 */
export function makeAdapter<S, O>(family: Family, refs: Refs, complexity: Readonly<Record<string, string>>, apply: Apply<S, O>, normalizeOp?: NormalizeOp<S>): AnyAdapter {
    return {
        family,
        refs,
        ops: makeOps(family, complexity, refs),
        apply: (state: unknown, op: RawOp, self: string) => {
            let next = op;
            if (normalizeOp) {
                const normalized = normalizeOp(op, state as S);
                if (!normalized.ok) return rejectOp(family, state, op, normalized.error);
                next = normalized.op;
            }
            return apply(state as S, next as unknown as O, self) as AnyOutcome;
        },
    };
}
