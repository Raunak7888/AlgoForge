/* R3-MANAGED: the hand-written overlay matches the real registry and compiler. */
import { describe, expect, it } from "vitest";
import { analyzeScript } from "../analyze";
import { ARG_EXAMPLES, type OpHints } from "./argExamples";
import { DS_TYPES, opsOf } from "./registry";

const hintsOf = (name: string) => (ARG_EXAMPLES as Readonly<Record<string, OpHints | undefined>>)[name];

describe("ARG_EXAMPLES", () => {
  it("has an entry for every data structure and nothing else", () => {
    expect(Object.keys(ARG_EXAMPLES).sort()).toEqual(DS_TYPES.map((t) => t.name).sort());
  });

  it("covers every json argument with at least one example", () => {
    const missing: string[] = [];
    for (const ds of DS_TYPES)
      for (const [op, meta] of Object.entries(opsOf(ds)))
        for (const a of meta.args)
          if (a.kind === "json" && !hintsOf(ds.name)?.[op]?.[a.name]?.examples?.length) missing.push(`${ds.name}.${op}.${a.name}`);
    expect(missing).toEqual([]);
  });

  it("names only real operations and arguments of a kind worth hinting", () => {
    const problems: string[] = [];
    for (const [dsName, ops] of Object.entries(ARG_EXAMPLES)) {
      const ds = DS_TYPES.find((t) => t.name === dsName);
      if (!ds) {
        problems.push(`${dsName}: unknown structure`);
        continue;
      }
      for (const [op, args] of Object.entries(ops))
        for (const [arg, hint] of Object.entries(args)) {
          const kind = opsOf(ds)[op]?.args.find((a) => a.name === arg)?.kind;
          const where = `${dsName}.${op}.${arg}`;
          if (kind === undefined) problems.push(`${where}: no such operation or argument`);
          else if (!["json", "primitive", "enum"].includes(kind)) problems.push(`${where}: ${kind} arguments are not hinted`);
          else if (kind !== "json" && hint.examples) problems.push(`${where}: only json arguments take examples`);
          if (!hint.note && !hint.examples?.length) problems.push(`${where}: empty hint`);
        }
    }
    expect(problems).toEqual([]);
  });

  it("every example runs through the real compiler with no error and no rejected operation", () => {
    const failures: string[] = [];
    for (const [dsName, ops] of Object.entries(ARG_EXAMPLES))
      for (const [op, args] of Object.entries(ops))
        for (const [arg, hint] of Object.entries(args))
          for (const example of hint.examples ?? []) {
            const a = analyzeScript(JSON.stringify([{ step: 1, id: "X", ds: dsName, op, [arg]: example }]));
            if (!a.ok || a.rejectedOps !== 0) failures.push(`${dsName}.${op}.${arg} ${JSON.stringify(example)}: ${a.diagnostics.map((d) => d.message).join(" | ")}`);
          }
    expect(failures).toEqual([]);
  });
});
