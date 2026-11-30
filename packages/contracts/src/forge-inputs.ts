/* R5-MANAGED: pure validation of ForgeCode inputs. Shared by the API and the web app. No I/O, no coercion, no truncation. */
import type { ForgeInputField } from "./forge";

export interface ForgeInputError {
  /** The field name, or "" for an error about the whole inputs object. */
  field: string;
  message: string;
}
export type ForgeInputsCheck = { ok: true; inputs: Record<string, unknown> } | { ok: false; errors: ForgeInputError[] };

export const GRAPH_WEIGHT_LIMIT = 1000;
export const GRAPH_LABEL_MAX_CHARS = 20;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};
const isInt = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);
const has = (o: object, key: string): boolean => Object.prototype.hasOwnProperty.call(o, key);

function graphProblem(field: Extract<ForgeInputField, { kind: "graph" }>, value: unknown): string | null {
  if (!isRecord(value)) return "must be an object like { vertices: [...], edges: [[0, 1]] }.";
  for (const key of Object.keys(value)) {
    if (key !== "vertices" && key !== "edges") return `has an unknown property "${key}". Use vertices and edges only.`;
  }
  const { vertices, edges } = value;
  if (!Array.isArray(vertices)) return "needs vertices: a list of labels.";
  if (vertices.length < 1 || vertices.length > field.maxVertices) return `needs 1 to ${field.maxVertices} vertices (got ${vertices.length}).`;
  for (const v of vertices) {
    if (typeof v !== "string" || v.length === 0 || v.length > GRAPH_LABEL_MAX_CHARS) return `vertex labels must be text of 1 to ${GRAPH_LABEL_MAX_CHARS} characters.`;
  }
  if (!Array.isArray(edges)) return "needs edges: a list of [from, to] pairs.";
  if (edges.length > field.maxEdges) return `has ${edges.length} edges; the limit is ${field.maxEdges}.`;
  const want = field.weighted ? 3 : 2;
  for (let i = 0; i < edges.length; i++) {
    const e: unknown = edges[i];
    if (!Array.isArray(e) || e.length !== want) return `edge ${i} must be ${field.weighted ? "[from, to, weight]" : "[from, to]"}.`;
    const from: unknown = e[0];
    const to: unknown = e[1];
    if (!isInt(from) || !isInt(to) || from < 0 || to < 0 || from >= vertices.length || to >= vertices.length) {
      return `edge ${i} must connect vertex positions between 0 and ${vertices.length - 1}.`;
    }
    if (field.weighted) {
      const w: unknown = e[2];
      if (!isInt(w) || Math.abs(w) > GRAPH_WEIGHT_LIMIT) return `edge ${i} needs a whole-number weight between -${GRAPH_WEIGHT_LIMIT} and ${GRAPH_WEIGHT_LIMIT}.`;
    }
  }
  return null;
}

/** The first problem with one value, or null. Messages read as "<field> <message>". */
export function validateForgeFieldValue(field: ForgeInputField, value: unknown): string | null {
  switch (field.kind) {
    case "int":
      if (!isInt(value)) return "must be a whole number.";
      if (value < field.min || value > field.max) return `must be between ${field.min} and ${field.max}.`;
      return null;
    case "intArray": {
      if (!Array.isArray(value)) return "must be a list of whole numbers.";
      if (value.length < field.minLength || value.length > field.maxLength) return `needs ${field.minLength} to ${field.maxLength} numbers (got ${value.length}).`;
      for (let i = 0; i < value.length; i++) {
        const n: unknown = value[i];
        if (!isInt(n)) return `item ${i + 1} must be a whole number.`;
        if (n < field.min || n > field.max) return `item ${i + 1} must be between ${field.min} and ${field.max}.`;
      }
      if (field.sorted) for (let i = 1; i < value.length; i++) if (value[i - 1] > value[i]) return "must be sorted in ascending order.";
      if (field.unique && new Set(value).size !== value.length) return "must not contain duplicates.";
      return null;
    }
    case "string":
      if (typeof value !== "string") return "must be text.";
      if (value.length > field.maxLength) return `can have at most ${field.maxLength} characters (got ${value.length}).`;
      return null;
    case "bool":
      return typeof value === "boolean" ? null : "must be true or false.";
    case "graph":
      return graphProblem(field, value);
  }
}

/**
 * Checks `inputs` against `spec`: every field present and valid, nothing extra.
 * Never changes a value: no coercion, no clamping, no truncation.
 */
export function validateForgeInputs(spec: readonly ForgeInputField[], inputs: unknown): ForgeInputsCheck {
  if (!isRecord(inputs)) return { ok: false, errors: [{ field: "", message: "The inputs must be an object." }] };
  const errors: ForgeInputError[] = [];
  const known = new Set(spec.map((f) => f.name));
  for (const key of Object.keys(inputs)) {
    if (!known.has(key)) errors.push({ field: key, message: "is not a declared input." });
  }
  for (const field of spec) {
    if (!has(inputs, field.name)) {
      errors.push({ field: field.name, message: "is required." });
      continue;
    }
    const problem = validateForgeFieldValue(field, inputs[field.name]);
    if (problem) errors.push({ field: field.name, message: problem });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, inputs };
}
