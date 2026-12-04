/* R3-MANAGED: the shared operation reference. */
import { describe, expect, it } from "vitest";
import { ARG_EXAMPLES } from "../core/argExamples";
import { DS_TYPES } from "../core/registry";
import { operationReference } from "./reference";

describe("operationReference", () => {
  const text = operationReference();

  it("is pure: the same text on every call", () => {
    expect(operationReference()).toBe(text);
  });
  it("mentions every structure", () => {
    for (const t of DS_TYPES) expect(text).toContain(t.name);
  });
  it("shows the json arguments with working examples", () => {
    for (const key of ["initialize.data", "setProps.props", "addVertex.at", "initialize.entries (map)", "initialize.entries (set)"]) {
      expect(text).toContain(`  - ${key}: `);
    }
    expect(text).toContain(JSON.stringify(ARG_EXAMPLES.graph.initialize.data.examples?.[0]));
  });
  it("shares a hint when every structure of a line has it, and scopes it otherwise", () => {
    expect(text).toContain("  - insert.value: A BST holds");
    expect(text).toContain("  - set.key (map): ");
    expect(text).toContain("  - add.key (set): ");
  });
  it("renders no placeholder text", () => {
    expect(text).not.toMatch(/undefined|\[object Object\]/);
  });
});
