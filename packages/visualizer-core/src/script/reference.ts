import { ARG_EXAMPLES, type ArgHint, type OpHints } from "../core/argExamples";
import { DS_TYPES, opsOf } from "../core/registry";
import type { DsType } from "../core/types";

/** ARG_EXAMPLES is keyed by structure name; a structure without an entry simply has no hints. */
const hintsFor = (ds: DsType): OpHints | undefined => (ARG_EXAMPLES as Readonly<Record<string, OpHints | undefined>>)[ds.name];

function hintText(hint: ArgHint): string {
  const parts: string[] = [];
  if (hint.note) parts.push(hint.note);
  if (hint.examples?.length) parts.push(`Works as written: ${hint.examples.map((e) => JSON.stringify(e)).join(" or ")}`);
  return parts.join(" ");
}

function hintLines(ds: DsType): { key: string; text: string }[] {
  const hints = hintsFor(ds);
  if (!hints) return [];
  const out: { key: string; text: string }[] = [];
  for (const [op, meta] of Object.entries(opsOf(ds)))
    for (const a of meta.args) {
      if (a.ref) continue;
      const hint = hints[op]?.[a.name];
      const text = hint ? hintText(hint) : "";
      if (text) out.push({ key: `${op}.${a.name}`, text });
    }
  return out;
}

function opsLine(ds: DsType): string {
  return Object.values(opsOf(ds))
    .map((meta) => {
      const args = meta.args
        .filter((a) => !a.ref)
        .map((a) => `${a.name}${a.optional ? "?" : ""}${a.kind === "enum" && a.values ? `:${a.values.join("|")}` : ""}`);
      return `${meta.name}(${args.join(", ")})`;
    })
    .join(", ");
}

/**
 * Every structure and operation the compiler accepts, generated from the real registry plus the hand-written
 * ARG_EXAMPLES overlay, so the prompt cannot drift from the compiler. Structures with identical operations share a line.
 * Indented lines under a line give accepted argument shapes and examples. Pure: no state, same text every call.
 */
export function operationReference(): string {
  const groups = new Map<string, { ops: string; members: DsType[] }>();
  for (const ds of DS_TYPES) {
    const ops = opsLine(ds);
    const g = groups.get(ops);
    if (g) g.members.push(ds);
    else groups.set(ops, { ops, members: [ds] });
  }
  const lines: string[] = [];
  for (const g of groups.values()) {
    lines.push(`- ${g.members.map((m) => m.name).join(" / ")}: ${g.ops}`);
    const byKey = new Map<string, Map<string, string[]>>();
    for (const m of g.members)
      for (const { key, text } of hintLines(m)) {
        const byText = byKey.get(key) ?? new Map<string, string[]>();
        byText.set(text, [...(byText.get(text) ?? []), m.name]);
        byKey.set(key, byText);
      }
    for (const [key, byText] of byKey)
      for (const [text, names] of byText) {
        const scope = names.length === g.members.length ? "" : ` (${names.join(" / ")})`;
        lines.push(`  - ${key}${scope}: ${text}`);
      }
  }
  return lines.join("\n");
}
