/* Catalog builder. An algorithm is written as one compact definition; this turns it into a CatalogEntry.
 * The visualizer script is NOT hand written: it is RECORDED by running the entry's ForgeCode on its default
 * inputs with the same recorder runtime the browser uses. So script, ForgeCode and inputs can never disagree.
 * A ForgeCode that fails is not thrown at import time; it is listed in BUILD_ERRORS and the verifier reports it. */
import type { ForgeInputField } from "@algoforge/contracts";
import { scriptFromEntries } from "@algoforge/visualizer-core";
import { runLocal } from "@algoforge/visualizer-core/src/forge/run-local";
import { defineAlgorithm, type CatalogEntry } from "./types";

export const BUILD_ERRORS: string[] = [];

/** Colours with one meaning everywhere (same as the forge prompt). Prepended to every ForgeCode. */
const PRELUDE =
  'const BLUE = "#2196F3";\nconst PURPLE = "#9C27B0";\nconst ORANGE = "#FF9800";\nconst RED = "#FF430F";\nconst GREEN = "#4CAF50";\n';

export interface Def {
  slug: string;
  name: string;
  cat: string;
  level: "beginner" | "intermediate" | "advanced";
  tags: string[];
  time: [best: string, average: string, worst: string];
  space: string;
  desc: string;
  js: string;
  py: string;
  overview: string;
  how: string;
  pseudo: string;
  uses: string[];
  pitfalls: string[];
  variants: [string, string][];
  pre?: string[];
  related?: string[];
  spec: ForgeInputField[];
  code: string;
}

export function algo(d: Def): CatalogEntry {
  const forgeCode = PRELUDE + d.code.trim() + "\n";
  const defaultInputs: Record<string, unknown> = Object.fromEntries(d.spec.map((field) => [field.name, field.default]));
  let script = "[]";
  const run = runLocal(forgeCode, defaultInputs);
  if (run.ok) script = scriptFromEntries(run.entries);
  else BUILD_ERRORS.push(d.slug + ": the ForgeCode failed on its default inputs (" + run.code + "): " + run.message);

  return defineAlgorithm({
    slug: d.slug,
    name: d.name,
    description: d.desc,
    categoryId: d.cat,
    difficulty: d.level,
    tags: d.tags,
    complexity: { time: { best: d.time[0], average: d.time[1], worst: d.time[2] }, space: d.space },
    javascript: d.js.trim(),
    python: d.py.trim(),
    content: {
      overview: d.overview,
      howItWorks: d.how.trim(),
      pseudocode: d.pseudo.trim(),
      useCases: d.uses,
      pitfalls: d.pitfalls,
      variants: d.variants.map(([name, note]) => ({ name, note })),
      prerequisites: d.pre ?? [],
      relatedSlugs: d.related ?? [],
    },
    script,
    forgeCode,
    inputSpec: d.spec,
    defaultInputs,
  });
}

/** Input field builders. Every default satisfies its own constraints (the contract checks that). */
export const f = {
  arr: (
    name: string,
    label: string,
    description: string,
    o: { min: number; max: number; minLength: number; maxLength: number; def: number[]; sorted?: boolean; unique?: boolean },
  ): ForgeInputField => ({
    kind: "intArray", name, label, description,
    minLength: o.minLength, maxLength: o.maxLength, min: o.min, max: o.max,
    sorted: o.sorted ?? false, unique: o.unique ?? false, default: o.def,
  }),
  int: (name: string, label: string, description: string, min: number, max: number, def: number): ForgeInputField => ({
    kind: "int", name, label, description, min, max, default: def,
  }),
  str: (name: string, label: string, description: string, maxLength: number, def: string): ForgeInputField => ({
    kind: "string", name, label, description, maxLength, default: def,
  }),
  graph: (
    name: string,
    label: string,
    description: string,
    o: { vertices: string[]; edges: number[][]; maxVertices?: number; maxEdges?: number; directed?: boolean; weighted?: boolean },
  ): ForgeInputField => ({
    kind: "graph", name, label, description,
    maxVertices: o.maxVertices ?? 6, maxEdges: o.maxEdges ?? 9,
    directed: o.directed ?? false, weighted: o.weighted ?? false,
    default: { vertices: o.vertices, edges: o.edges },
  }),
};
