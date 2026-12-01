/* R7-MANAGED: the text "Ask AI" puts in the assistant's input. Pure: no store, no network. */
import { LIMITS } from "@algoforge/contracts";

const MAX_CHARS = LIMITS.message.maxChars - 200;

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const clip = (text: string): string => (text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS - 1).trimEnd()}\u2026` : text);

export function bottleneckPrefill(b: { issue: string; location?: string }): string {
  const where = b.location && oneLine(b.location) !== "" ? ` (${oneLine(b.location)})` : "";
  return clip(`Explain this bottleneck: ${oneLine(b.issue)}${where}`);
}

export function improvementPrefill(suggestion: string): string {
  return clip(`Show me how to apply this improvement: ${oneLine(suggestion)}`);
}

export function edgeCasePrefill(edgeCase: string): string {
  return clip(`How should my code handle this edge case: ${oneLine(edgeCase)}`);
}
