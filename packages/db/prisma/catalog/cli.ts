/* R9-MANAGED: the command behind `pnpm db:verify:catalog`. Returns the exit code; never throws on a bad catalog. */
import { CATALOG, CATEGORIES } from "./index";
import type { CatalogCategory } from "./categories";
import type { CatalogEntry } from "./types";
import { formatReport, verifyCatalog } from "./verify";

/** The long-term goal. The enforced minimum is the --min flag, raised as batches land. */
export const TARGET_ALGORITHMS = 40;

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
  return report.ok ? 0 : 1;
}
