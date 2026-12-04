/* R4-MANAGED: recorded entries -> script text for the existing visualizer (loaded through store.loadScriptText). */
import type { ForgeEntry } from "./types";

export function scriptFromEntries(entries: readonly ForgeEntry[]): string {
  return JSON.stringify(entries, null, 2);
}
