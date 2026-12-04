/* R10-MANAGED: content sections render the data, keep formatting, stay safe and tolerate missing optional parts. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AlgorithmExplanation,
  AlgorithmLinks,
  AlgorithmOverview,
  AlgorithmPitfalls,
  AlgorithmPseudocode,
  AlgorithmUseCases,
  AlgorithmVariants,
} from "./AlgorithmContent";

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("AlgorithmContent", () => {
  it("renders the overview under a heading", () => {
    const out = html(createElement(AlgorithmOverview, { text: "What it does." }));
    expect(out).toContain("What it does.");
    expect(out).toContain("<h2");
  });
  it("renders the explanation as Markdown, safely", () => {
    const md = "1. First **step**\n2. Second\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(1)) and [good](https://example.com)";
    const out = html(createElement(AlgorithmExplanation, { markdown: md }));
    expect(out).toContain("<strong>step</strong>");
    expect(out).not.toContain("<script");
    expect(out).toContain("&lt;script&gt;");
    expect(out).not.toContain('href="javascript:');
    expect(out).toContain('href="https://example.com/"');
  });
  it("keeps the line breaks and indentation of the pseudocode", () => {
    const out = html(createElement(AlgorithmPseudocode, { text: "procedure f(A)\n  return A" }));
    expect(out).toContain("<pre");
    expect(out).toContain("procedure f(A)\n  return A");
  });
  it("renders lists and variants, and nothing for empty optional parts", () => {
    expect(html(createElement(AlgorithmUseCases, { items: ["A use"] }))).toContain("A use");
    expect(html(createElement(AlgorithmPitfalls, { items: ["A pitfall"] }))).toContain("A pitfall");
    expect(html(createElement(AlgorithmVariants, { variants: [{ name: "Lower bound", note: "First match." }] }))).toContain("Lower bound");
    expect(html(createElement(AlgorithmUseCases, { items: [] }))).toBe("");
    expect(html(createElement(AlgorithmVariants, { variants: [] }))).toBe("");
  });
  it("links only to algorithms that are published, so no link is broken", () => {
    const known = new Map([["binary-search", "Binary Search"]]);
    const out = html(createElement(AlgorithmLinks, { id: "related", title: "Related algorithms", slugs: ["binary-search", "unpublished-one"], known }));
    expect(out).toContain('href="/algos/binary-search"');
    expect(out).toContain("Binary Search");
    expect(out).not.toContain("unpublished-one");
    expect(html(createElement(AlgorithmLinks, { id: "p", title: "P", slugs: ["nope"], known }))).toBe("");
    expect(html(createElement(AlgorithmLinks, { id: "p", title: "P", slugs: [], known }))).toBe("");
  });
});
