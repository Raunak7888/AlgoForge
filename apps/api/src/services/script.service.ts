import type { ErrorDetail } from "@algoforge/contracts";
import { analyzeScript, type ScriptAnalysis } from "@algoforge/visualizer-core";
import { AppError } from "../utils/app-error";

const MAX_DETAILS = 20;

/** Compile a script with the same compiler the browser uses. Never throws. */
export function checkScript(text: string): ScriptAnalysis {
  return analyzeScript(text);
}

/** Throws a 400 with line numbers when the script has errors. Warnings (rejected operations) are allowed. */
export function assertValidScript(text: string): ScriptAnalysis {
  const analysis = analyzeScript(text);
  if (analysis.ok) return analysis;
  const errors = analysis.diagnostics.filter((d) => d.severity === "error");
  const details: ErrorDetail[] = errors.slice(0, MAX_DETAILS).map((d) => ({
    path: `script:${d.line}:${d.column}`,
    message: d.message,
  }));
  const first = errors[0];
  throw AppError.badRequest(first ? `Invalid script: ${first.message}` : "Invalid script.", details);
}

const MAX_CLEAN_DETAILS = 5;
/** compile.ts words a rejected operation as "<call> was rejected: <reason>". */
const REJECTED_OPERATION = / was rejected: /;

/**
 * The strict gate for scripts that are published (the public catalog): a script that compiles but has rejected
 * operations is refused with a 400 that lists the first five. assertValidScript stays the check for ordinary
 * user saves, where warnings are allowed.
 */
export function assertCleanScript(text: string): ScriptAnalysis {
  const analysis = assertValidScript(text);
  if (analysis.rejectedOps === 0) return analysis;
  const warnings = analysis.diagnostics.filter((d) => d.severity === "warning");
  const rejected = warnings.filter((d) => REJECTED_OPERATION.test(d.message));
  const relevant = (rejected.length > 0 ? rejected : warnings).slice(0, MAX_CLEAN_DETAILS);
  const details: ErrorDetail[] = relevant.map((d) => ({ path: `script:${d.line}:${d.column}`, message: d.message }));
  const n = analysis.rejectedOps;
  const first = relevant[0];
  throw AppError.badRequest(
    `A published script cannot contain rejected operations (${n} found${first ? `; first: ${first.message}` : ""}).`,
    details,
  );
}
