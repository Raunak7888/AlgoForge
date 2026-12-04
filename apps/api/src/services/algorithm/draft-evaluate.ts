/* R9-MANAGED: judges one AI answer for an algorithm draft. Pure. Uses the real contracts, the real script
 * compiler (strict: no rejected operation) and the real ForgeCode static check. */
import { AlgorithmDraftOutputSchema, LIMITS, validateForgeInputs, type AlgorithmDraftOutput, type ErrorDetail } from "@algoforge/contracts";
import { sanitizeJson } from "../lib/ai-output";
import { checkForgeCode } from "../forge/static-check";
import { checkScript } from "../script.service";

export interface DraftContext {
  slug: string;
  knownSlugs: ReadonlySet<string>;
}
export type DraftEvaluation =
  | { ok: true; output: AlgorithmDraftOutput; scriptText: string }
  | { ok: false; problems: ErrorDetail[]; echo: string };

const MAX_PROBLEMS = 12;

export function evaluateDraftAnswer(raw: string, ctx: DraftContext): DraftEvaluation {
  const echo = raw.trim().slice(0, 12_000);
  const bad = (problems: ErrorDetail[]): DraftEvaluation => ({ ok: false, problems: problems.slice(0, MAX_PROBLEMS), echo });

  let value: unknown;
  try {
    value = JSON.parse(sanitizeJson(raw));
  } catch {
    return bad([{ path: "answer", message: "The output was not valid JSON. Return only one JSON object." }]);
  }
  const parsed = AlgorithmDraftOutputSchema.safeParse(value);
  if (!parsed.success) return bad(parsed.error.issues.map((i) => ({ path: i.path.join(".") || "answer", message: i.message })));

  const output = parsed.data;
  const problems: ErrorDetail[] = [];

  const scriptText = JSON.stringify(output.script, null, 2);
  if (scriptText.length > LIMITS.script.maxChars) {
    problems.push({ path: "script", message: `The script is too long (${scriptText.length} characters).` });
  } else {
    const analysis = checkScript(scriptText);
    for (const d of analysis.diagnostics.filter((x) => x.severity === "error").slice(0, 6)) problems.push({ path: `script:${d.line}:${d.column}`, message: d.message });
    if (analysis.ok && analysis.rejectedOps > 0) {
      problems.push({ path: "script", message: `${analysis.rejectedOps} operation(s) were rejected by the compiler.` });
      for (const d of analysis.diagnostics.filter((x) => x.severity === "warning").slice(0, 5)) problems.push({ path: `script:${d.line}:${d.column}`, message: d.message });
    }
  }

  if (output.forgeCode !== undefined) {
    const code = checkForgeCode(output.forgeCode);
    if (!code.ok) for (const d of code.diagnostics) problems.push({ path: `forgeCode:${d.line}:${d.column}`, message: d.message });
    if (output.inputSpec && output.defaultInputs) {
      const checked = validateForgeInputs(output.inputSpec, output.defaultInputs);
      if (!checked.ok) for (const e of checked.errors) problems.push({ path: `defaultInputs.${e.field}`.replace(/\.$/, ""), message: e.message });
    }
  }

  for (const field of ["prerequisites", "relatedSlugs"] as const) {
    for (const slug of output.content[field]) {
      if (slug === ctx.slug) problems.push({ path: `content.${field}`, message: "The algorithm lists itself." });
      else if (!ctx.knownSlugs.has(slug)) problems.push({ path: `content.${field}`, message: `"${slug}" is not a known slug.` });
    }
  }

  return problems.length > 0 ? bad(problems) : { ok: true, output, scriptText };
}
