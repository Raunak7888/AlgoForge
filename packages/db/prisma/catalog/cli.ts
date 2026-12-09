/* The command behind `pnpm db:verify:catalog`. Returns the exit code; never throws on a bad catalog. */
import { CATALOG, CATEGORIES } from "./index";
import { BUILD_ERRORS } from "./build";
import type { CatalogCategory } from "./categories";
import type { CatalogEntry } from "./types";
import { formatReport, verifyCatalog } from "./verify";

/** The number of algorithms the catalog is meant to hold. */
export const TARGET_ALGORITHMS = 41;

export function runCli(
  argv: readonly string[],
  entries: readonly CatalogEntry[] = CATALOG,
  categories: readonly CatalogCategory[] = CATEGORIES,
  out: (line: string) => void = console.log,
): number {
  let min = 1;
  const at = argv.indexOf("--min");
  if (at >= 0) {
    min = Number(argv[at + 1]);
    if (!Number.isInteger(min) || min < 0) {
      out("--min needs a whole number.");
      return 1;
    }
  }
  const report = verifyCatalog(entries, categories, { min });
  for (const line of formatReport(report, TARGET_ALGORITHMS)) out(line);
  const forgeProblems = entries === CATALOG ? BUILD_ERRORS : [];
  for (const p of forgeProblems) out("  [forge] " + p);
  return report.ok && forgeProblems.length === 0 ? 0 : 1;
}
