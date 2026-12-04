/* R9-MANAGED: catalog verification. Pure: no database, no network. It reuses the real script compiler,
 * the real content/input contracts and the real ForgeCode static check; it adds no validators of its own. */
import { AlgorithmContentSchema, ForgeInputSpecSchema, ForgeInputsSchema, validateForgeInputs } from "@algoforge/contracts";
import { analyzeScript } from "@algoforge/visualizer-core";
// The static check lives in the API. Imported by path so there is exactly one implementation.
import { checkForgeCode } from "../../../../apps/api/src/services/forge/static-check";
import type { CatalogCategory } from "./categories";
import type { CatalogEntry } from "./types";

export type CheckKind = "catalog" | "metadata" | "content" | "code" | "script" | "forge" | "relations";
export interface CatalogProblem {
  check: CheckKind;
  message: string;
}
export interface EntryResult {
  slug: string;
  problems: CatalogProblem[];
}
export interface CatalogReport {
  total: number;
  passed: string[];
  failed: EntryResult[];
  global: CatalogProblem[];
  minRequired: number;
  ok: boolean;
}

const BIG_O = /^O\(.+\)(\s.*)?$/;
const KEBAB = /^[a-z0-9-]+$/;
const MIN_CODE_CHARS = 20;
const MAX_SCRIPT_PROBLEMS = 6;

const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

function checkEntry(e: CatalogEntry, categoryIds: ReadonlySet<string>, slugs: ReadonlySet<string>): CatalogProblem[] {
  const out: CatalogProblem[] = [];
  const add = (check: CheckKind, message: string) => out.push({ check, message });

  // metadata
  if (!text(e.id)) add("metadata", "id is missing.");
  if (!text(e.slug) || !KEBAB.test(e.slug)) add("metadata", "slug is missing or not kebab-case.");
  if (!text(e.name)) add("metadata", "name is missing.");
  if (!text(e.description)) add("metadata", "description is missing.");
  if (!categoryIds.has(e.categoryId)) add("metadata", `category "${String(e.categoryId)}" does not exist.`);
  if (!Array.isArray(e.tags) || e.tags.length === 0) add("metadata", "at least one tag is needed.");
  const c = e.complexity;
  const fields: [string, unknown][] = [
    ["time.best", c?.time?.best],
    ["time.average", c?.time?.average],
    ["time.worst", c?.time?.worst],
    ["space", c?.space],
  ];
  for (const [name, value] of fields) {
    if (!text(value)) add("metadata", `complexity.${name} is missing.`);
    else if (!BIG_O.test(value)) add("metadata", `complexity.${name} "${value}" is not Big-O text such as O(n log n).`);
  }

  // display code
  for (const lang of ["javascript", "python"] as const) {
    const code = e[lang];
    if (!text(code)) add("code", `${lang} display code is missing or empty.`);
    else if (code.trim().length < MIN_CODE_CHARS) add("code", `${lang} display code is suspiciously short.`);
  }

  // content
  const parsed = AlgorithmContentSchema.safeParse(e.content);
  if (!parsed.success) {
    for (const i of parsed.error.issues) add("content", `content.${i.path.join(".") || "(root)"}: ${i.message}`);
  } else {
    for (const field of ["prerequisites", "relatedSlugs"] as const) {
      for (const ref of parsed.data[field]) {
        if (ref === e.slug) add("relations", `${field} lists the algorithm itself.`);
        else if (!slugs.has(ref)) add("relations", `${field}: "${ref}" is not in the catalog.`);
      }
    }
  }

  // visualization script: the real compiler, strict
  if (!text(e.script)) add("script", "visualizer script is missing.");
  else {
    const analysis = analyzeScript(e.script);
    for (const d of analysis.diagnostics.filter((x) => x.severity === "error").slice(0, MAX_SCRIPT_PROBLEMS)) {
      add("script", `${d.line}:${d.column} ${d.message}`);
    }
    if (analysis.ok && analysis.rejectedOps > 0) {
      const rejected = analysis.diagnostics.filter((x) => x.severity === "warning").slice(0, MAX_SCRIPT_PROBLEMS);
      add("script", `${analysis.rejectedOps} rejected operation(s).`);
      for (const d of rejected) add("script", `${d.line}:${d.column} ${d.message}`);
    }
  }

  // ForgeCode, input spec, default inputs: all or none
  const given = [e.forgeCode, e.inputSpec, e.defaultInputs].filter((v) => v !== undefined && v !== null).length;
  if (given > 0 && given < 3) add("forge", "forgeCode, inputSpec and defaultInputs must be set together.");
  if (given === 3) {
    const code = checkForgeCode(e.forgeCode);
    if (!code.ok) for (const d of code.diagnostics) add("forge", `forgeCode ${d.line}:${d.column} ${d.message}`);
    const spec = ForgeInputSpecSchema.safeParse(e.inputSpec);
    if (!spec.success) for (const i of spec.error.issues) add("forge", `inputSpec.${i.path.join(".")}: ${i.message}`);
    const inputs = ForgeInputsSchema.safeParse(e.defaultInputs);
    if (!inputs.success) add("forge", "defaultInputs must be an object.");
    if (spec.success && inputs.success) {
      const checked = validateForgeInputs(spec.data, inputs.data);
      if (!checked.ok) for (const x of checked.errors) add("forge", `defaultInputs.${x.field} ${x.message}`.trim());
    }
  }
  return out;
}

export function verifyCatalog(entries: readonly CatalogEntry[], categories: readonly CatalogCategory[], options: { min?: number } = {}): CatalogReport {
  const minRequired = options.min ?? 1;
  const global: CatalogProblem[] = [];
  const addGlobal = (message: string) => global.push({ check: "catalog", message });

  const ids = new Map<string, number>();
  const slugCount = new Map<string, number>();
  for (const e of entries) {
    ids.set(e.id, (ids.get(e.id) ?? 0) + 1);
    slugCount.set(e.slug, (slugCount.get(e.slug) ?? 0) + 1);
  }
  for (const [id, n] of ids) if (n > 1) addGlobal(`id ${id} is used ${n} times.`);
  for (const [slug, n] of slugCount) if (n > 1) addGlobal(`slug "${slug}" is used ${n} times.`);

  const orders = new Map<number, string[]>();
  for (const c of categories) orders.set(c.sortOrder, [...(orders.get(c.sortOrder) ?? []), c.id]);
  for (const [order, list] of orders) if (list.length > 1) addGlobal(`categories ${list.join(", ")} share sortOrder ${order}.`);
  if (new Set(categories.map((c) => c.id)).size !== categories.length) addGlobal("category ids are not unique.");
  if (entries.length < minRequired) addGlobal(`the catalog has ${entries.length} algorithms; at least ${minRequired} are required.`);

  const categoryIds = new Set(categories.map((c) => c.id));
  const slugs = new Set(entries.map((e) => e.slug));
  const results: EntryResult[] = entries.map((e) => ({ slug: String(e.slug), problems: checkEntry(e, categoryIds, slugs) }));
  const failed = results.filter((r) => r.problems.length > 0);
  return {
    total: entries.length,
    passed: results.filter((r) => r.problems.length === 0).map((r) => r.slug),
    failed,
    global,
    minRequired,
    ok: failed.length === 0 && global.length === 0,
  };
}

export function formatReport(report: CatalogReport, target: number): string[] {
  const lines = [
    "Catalog verification",
    `  Algorithms checked: ${report.total}`,
    `  Passed: ${report.passed.length}`,
    `  Failed: ${report.failed.length}`,
  ];
  if (report.failed.length > 0) lines.push(`  Failed slugs: ${report.failed.map((f) => f.slug).join(", ")}`);
  for (const f of report.failed) for (const p of f.problems) lines.push(`  [${f.slug}] (${p.check}) ${p.message}`);
  for (const p of report.global) lines.push(`  [catalog] ${p.message}`);
  lines.push(`  Target: ${target} algorithms. Required right now: ${report.minRequired}. Have: ${report.total}.`);
  lines.push(report.ok ? "RESULT: OK" : "RESULT: FAILED");
  return lines;
}
