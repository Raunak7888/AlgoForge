/* R5-MANAGED: judges one AI answer for ForgeCode generation (JSON, schema, static check, inputs). Pure: no env, no I/O. */
import { GenerateForgeOutputSchema, validateForgeInputs, type GenerateForgeOutput } from "@algoforge/contracts";
import { sanitizeJson } from "../lib/ai-output";
import { checkForgeCode, staticCheckProblems } from "./static-check";

export type ForgeStage = "json" | "schema" | "static" | "inputs";
export interface ForgeEvaluation {
  ok: boolean;
  output: GenerateForgeOutput | null;
  /** The first stage that failed. */
  stage: ForgeStage | null;
  problems: string[];
  /** What goes back to the model on a retry. */
  echo: string;
}

const MAX_PROBLEMS = 8;
const bad = (stage: ForgeStage, problems: string[], echo: string): ForgeEvaluation => ({ ok: false, output: null, stage, problems: problems.slice(0, MAX_PROBLEMS), echo });

/** Judges a value that is already parsed (also used to re-check cached results). */
export function evaluateForgeValue(value: unknown, echo = ""): ForgeEvaluation {
  const parsed = GenerateForgeOutputSchema.safeParse(value);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".") || "answer"}: ${i.message}`);
    return bad("schema", problems, echo);
  }
  const output = parsed.data;
  const checked = checkForgeCode(output.forgeCode);
  if (!checked.ok) return bad("static", staticCheckProblems(checked), echo);
  const inputs = validateForgeInputs(output.inputSpec, output.inputs);
  if (!inputs.ok) return bad("inputs", inputs.errors.map((e) => (e.field ? `inputs.${e.field} ${e.message}` : e.message)), echo);
  return { ok: true, output, stage: null, problems: [], echo };
}

export function evaluateForgeAnswer(raw: string): ForgeEvaluation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(sanitizeJson(raw));
  } catch {
    return bad("json", ["The output was not valid JSON. Return only one JSON object with forgeCode, inputSpec and inputs."], raw.slice(0, 4000));
  }
  return evaluateForgeValue(parsed, raw.trim().slice(0, 12_000));
}
