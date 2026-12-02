/* R9-MANAGED: verifies every catalog entry. Exit code 1 when any check fails.
   Usage: pnpm db:verify:catalog   (the db package script adds --min <n>) */
import { runCli } from "./catalog/cli";

process.exitCode = runCli(process.argv.slice(2));
