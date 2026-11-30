/* R6-MANAGED: pure helpers for the input panel: parsing, random values that respect the spec, graph editing. */
import { validateForgeFieldValue, type ForgeInputField } from "@algoforge/contracts";

export type FieldOf<K extends ForgeInputField["kind"]> = Extract<ForgeInputField, { kind: K }>;
export interface GraphValue {
  vertices: string[];
  edges: number[][];
}
type Rng = () => number;

const pick = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));

export function parseWholeNumber(text: string): number | null {
  const t = text.trim();
  if (!/^[+-]?\d+$/.test(t)) return null;
  const n = Number(t);
  return Number.isSafeInteger(n) ? n : null;
}

export function parseIntList(text: string): { ok: true; values: number[] } | { ok: false; message: string } {
  const parts = text.replace(/[[\]]/g, " ").split(/[\s,]+/).filter((p) => p !== "");
  const values: number[] = [];
  for (const part of parts) {
    const n = parseWholeNumber(part);
    if (n === null) return { ok: false, message: `"${part}" is not a whole number.` };
    values.push(n);
  }
  return { ok: true, values };
}

export const vertexLabel = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : `V${i + 1}`);

function generate(field: ForgeInputField, rng: Rng): unknown {
  switch (field.kind) {
    case "int":
      return pick(rng, field.min, field.max);
    case "bool":
      return rng() < 0.5;
    case "string": {
      const length = pick(rng, 1, Math.min(field.maxLength, 8));
      let s = "";
      for (let i = 0; i < length; i++) s += String.fromCharCode(97 + pick(rng, 0, 25));
      return s;
    }
    case "intArray": {
      const range = field.max - field.min + 1;
      let length = pick(rng, field.minLength, Math.min(field.maxLength, Math.max(field.minLength, 8)));
      if (field.unique) length = Math.min(length, range);
      const out: number[] = [];
      if (field.unique) {
        const seen = new Set<number>();
        while (out.length < length) {
          const n = pick(rng, field.min, field.max);
          if (!seen.has(n)) {
            seen.add(n);
            out.push(n);
          }
        }
      } else {
        for (let i = 0; i < length; i++) out.push(pick(rng, field.min, field.max));
      }
      return field.sorted ? out.sort((a, b) => a - b) : out;
    }
    case "graph": {
      const n = pick(rng, Math.min(2, field.maxVertices), Math.min(field.maxVertices, 6));
      const directed = field.directed === true;
      const pairs: number[][] = [];
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (a !== b && (directed || a < b)) pairs.push([a, b]);
      for (let i = pairs.length - 1; i > 0; i--) {
        const j = pick(rng, 0, i);
        [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
      }
      const lo = Math.min(n - 1, field.maxEdges, pairs.length);
      const count = pick(rng, lo, Math.max(lo, Math.min(field.maxEdges, pairs.length, n + 2)));
      return {
        vertices: Array.from({ length: n }, (_, i) => vertexLabel(i)),
        edges: pairs.slice(0, count).map(([a, b]) => (field.weighted ? [a, b, pick(rng, 1, 9)] : [a, b])),
      };
    }
  }
}

/** A random value that satisfies the field's own constraints. Falls back to the field's default if a spec cannot be met. */
export function randomValue(field: ForgeInputField, rng: Rng = Math.random): unknown {
  const value = generate(field, rng);
  return validateForgeFieldValue(field, value) === null ? value : field.default;
}

export function asGraph(value: unknown): GraphValue {
  const v = (typeof value === "object" && value !== null ? value : {}) as { vertices?: unknown; edges?: unknown };
  const vertices = Array.isArray(v.vertices) ? v.vertices.filter((x): x is string => typeof x === "string") : [];
  const edges = Array.isArray(v.edges)
    ? v.edges.filter((e): e is unknown[] => Array.isArray(e)).map((e) => e.filter((n): n is number => typeof n === "number"))
    : [];
  return { vertices, edges };
}

const copy = (g: GraphValue): GraphValue => ({ vertices: [...g.vertices], edges: g.edges.map((e) => [...e]) });

export function addVertex(g: GraphValue, field: FieldOf<"graph">): GraphValue | null {
  if (g.vertices.length >= field.maxVertices) return null;
  const used = new Set(g.vertices);
  let i = g.vertices.length;
  while (used.has(vertexLabel(i))) i++;
  const next = copy(g);
  next.vertices.push(vertexLabel(i));
  return next;
}

/** Edges touching the vertex are dropped; later vertex positions shift down. The last vertex cannot be removed. */
export function removeVertex(g: GraphValue, index: number): GraphValue | null {
  if (g.vertices.length <= 1 || index < 0 || index >= g.vertices.length) return null;
  return {
    vertices: g.vertices.filter((_, i) => i !== index),
    edges: g.edges.filter((e) => e[0] !== index && e[1] !== index).map((e) => [e[0] > index ? e[0] - 1 : e[0], e[1] > index ? e[1] - 1 : e[1], ...e.slice(2)]),
  };
}

export function renameVertex(g: GraphValue, index: number, label: string): GraphValue {
  const next = copy(g);
  next.vertices[index] = label;
  return next;
}

export function addEdge(g: GraphValue, field: FieldOf<"graph">): GraphValue | null {
  const n = g.vertices.length;
  if (n < 2 || g.edges.length >= field.maxEdges) return null;
  const directed = field.directed === true;
  const taken = new Set(g.edges.map((e) => `${e[0]}>${e[1]}`));
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      if (a === b || taken.has(`${a}>${b}`) || (!directed && taken.has(`${b}>${a}`))) continue;
      const next = copy(g);
      next.edges.push(field.weighted ? [a, b, 1] : [a, b]);
      return next;
    }
  }
  return null;
}

export function removeEdge(g: GraphValue, index: number): GraphValue {
  const next = copy(g);
  next.edges.splice(index, 1);
  return next;
}

export function setEdgeEnd(g: GraphValue, index: number, end: 0 | 1, vertex: number): GraphValue {
  const next = copy(g);
  if (next.edges[index]) next.edges[index][end] = vertex;
  return next;
}

export function setEdgeWeight(g: GraphValue, index: number, weight: number): GraphValue {
  const next = copy(g);
  if (next.edges[index]) next.edges[index][2] = weight;
  return next;
}
