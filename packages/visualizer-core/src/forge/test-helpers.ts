/* R4-MANAGED: small helpers for the forge tests (no test framework import). */
import type { ForgeEntry, ForgeError, ForgeOpEntry, ForgeRunResult, ForgeRunSuccess } from "./types";

export function expectOk(result: ForgeRunResult): ForgeRunSuccess {
  if (!result.ok) throw new Error(`Expected a successful run, got ${result.code}: ${result.message}`);
  return result;
}

export function expectError(result: ForgeRunResult): ForgeError {
  if (result.ok) throw new Error(`Expected the run to fail, but it recorded ${result.entries.length} entries.`);
  return result;
}

export const entry = (e: ForgeEntry): ForgeOpEntry => e as ForgeOpEntry;
