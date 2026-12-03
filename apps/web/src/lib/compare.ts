/* R10-MANAGED: the compare page's query handling and table rows. Pure. */
import type { AlgorithmDetailResponse } from "@algoforge/contracts";

export type CompareParams =
  | { ok: true; a: string; b: string }
  | { ok: false; reason: "none" | "missing" | "invalid" | "same"; message: string; a?: string; b?: string };

const SLUG_RE = /^[a-z0-9-]{1,100}$/;
const one = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

export function parseCompareParams(raw: { a?: string | string[]; b?: string | string[] }): CompareParams {
  const a = one(raw.a);
  const b = one(raw.b);
  if (!a && !b) return { ok: false, reason: "none", message: "Pick two algorithms to compare." };
  if (!a || !b) return { ok: false, reason: "missing", message: "Pick a second algorithm: a comparison needs two.", ...(a ? { a } : {}), ...(b ? { b } : {}) };
  if (!SLUG_RE.test(a) || !SLUG_RE.test(b)) return { ok: false, reason: "invalid", message: "One of the algorithm names in the address is not valid.", a, b };
  if (a === b) return { ok: false, reason: "same", message: "These are the same algorithm. Pick two different ones.", a, b };
  return { ok: true, a, b };
}

export interface ComparisonRow {
  label: string;
  a: string;
  b: string;
}

const dash = (v: string | null | undefined): string => (v && v.trim() !== "" ? v : "–");

/** Rows built from the real values of both algorithms. A missing value is shown as a dash, never invented. */
export function comparisonRows(a: AlgorithmDetailResponse, b: AlgorithmDetailResponse): ComparisonRow[] {
  return [
    { label: "Category", a: a.categoryLabel, b: b.categoryLabel },
    { label: "Difficulty", a: a.difficulty, b: b.difficulty },
    { label: "Time, best case", a: dash(a.complexity?.timeBest), b: dash(b.complexity?.timeBest) },
    { label: "Time, average case", a: dash(a.complexity?.timeAverage), b: dash(b.complexity?.timeAverage) },
    { label: "Time, worst case", a: dash(a.complexity?.timeWorst), b: dash(b.complexity?.timeWorst) },
    { label: "Space", a: dash(a.complexity?.space), b: dash(b.complexity?.space) },
  ];
}
