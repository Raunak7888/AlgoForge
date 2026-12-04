/* R9-MANAGED: everything that must be true before an algorithm is published. It collects ALL problems and
 * never repairs anything: no rejected operation is dropped, no content is filled in. */
import {
  AlgorithmContentSchema,
  ForgeInputSpecSchema,
  ForgeInputsSchema,
  validateForgeInputs,
  type ErrorDetail,
} from "@algoforge/contracts";
import { algorithmRepository } from "../../repositories/algorithm.repository";
import { AppError } from "../../utils/app-error";
import { checkForgeCode } from "../forge/static-check";
import { assertCleanScript } from "../script.service";

const MAX_DETAILS = 50;

export interface PublishCandidate {
  slug: string;
  script: string | null;
  content: unknown;
  forgeCode: string | null;
  inputSpec: unknown;
  defaultInputs: unknown;
}

export async function collectPublishProblems(c: PublishCandidate): Promise<ErrorDetail[]> {
  const problems: ErrorDetail[] = [];
  const add = (path: string, message: string) => problems.push({ path, message });

  // 1-3. structured content, and every slug it points to
  if (c.content === null || c.content === undefined) {
    add("content", "A published algorithm needs structured lesson content.");
  } else {
    const parsed = AlgorithmContentSchema.safeParse(c.content);
    if (!parsed.success) {
      for (const i of parsed.error.issues) add(`content.${i.path.join(".")}`.replace(/\.$/, ""), i.message);
    } else {
      for (const field of ["prerequisites", "relatedSlugs"] as const) {
        for (const slug of parsed.data[field]) {
          if (slug === c.slug) add(`content.${field}`, "An algorithm cannot list itself.");
          else if (!(await algorithmRepository.findBySlugExists(slug))) add(`content.${field}`, `No algorithm has the slug "${slug}".`);
        }
      }
    }
  }

  // 4-5. the visualization script through the strict gate (rejectedOps must be 0)
  if (!c.script) {
    add("script", "A published algorithm needs a visualizer script.");
  } else {
    try {
      assertCleanScript(c.script);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      add("script", error.message);
      for (const d of error.details ?? []) add(d.path, d.message);
    }
  }

  // 6, 8. ForgeCode (static check), its input fields and its default inputs
  const given = [c.forgeCode, c.inputSpec, c.defaultInputs].filter((v) => v !== null && v !== undefined).length;
  if (given > 0 && given < 3) {
    add("forgeCode", "forgeCode, inputSpec and defaultInputs must be set together.");
  } else if (given === 3) {
    const code = checkForgeCode(c.forgeCode);
    if (!code.ok) for (const d of code.diagnostics) add(`forgeCode:${d.line}:${d.column}`, d.message);
    const spec = ForgeInputSpecSchema.safeParse(c.inputSpec);
    if (!spec.success) for (const i of spec.error.issues) add(`inputSpec.${i.path.join(".")}`.replace(/\.$/, ""), i.message);
    const inputs = ForgeInputsSchema.safeParse(c.defaultInputs);
    if (!inputs.success) add("defaultInputs", "defaultInputs must be an object.");
    if (spec.success && inputs.success) {
      const checked = validateForgeInputs(spec.data, inputs.data);
      if (!checked.ok) for (const e of checked.errors) add(`defaultInputs.${e.field}`.replace(/\.$/, ""), e.message);
    }
  }
  // 7. A server-side sandbox dry run does not exist (decision: the browser runs ForgeCode), so none is invented here.
  return problems;
}

/** Throws a 400 listing every problem. Returns only when the algorithm may be published. */
export async function assertPublishable(c: PublishCandidate): Promise<void> {
  const problems = await collectPublishProblems(c);
  if (problems.length === 0) return;
  throw AppError.badRequest(`Cannot publish: ${problems.length} problem(s). First: ${problems[0].message}`, problems.slice(0, MAX_DETAILS));
}
