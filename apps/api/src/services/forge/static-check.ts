/* R5-MANAGED: AST-based static check of ForgeCode. Defence in depth only: the R4 sandbox is the real execution boundary.
 * The code is parsed (never executed) as the body of a function and every node is inspected. */
import * as acorn from "acorn";
import { LIMITS } from "@algoforge/contracts";

export const FORBIDDEN_IDENTIFIERS: readonly string[] = [
  "eval", "Function", "constructor", "__proto__", "prototype", "globalThis", "self", "window", "document", "fetch",
  "XMLHttpRequest", "WebSocket", "importScripts", "Worker", "postMessage", "setTimeout", "setInterval", "Reflect", "Proxy",
];
const FORBIDDEN = new Set(FORBIDDEN_IDENTIFIERS);
const FORBIDDEN_STRING = "constructor";
const MODULE_NODES = new Set(["ImportDeclaration", "ImportExpression", "ExportNamedDeclaration", "ExportDefaultDeclaration", "ExportAllDeclaration"]);
const PREFIX = "(function (viz, inputs, console) {";
const MAX_DIAGNOSTICS = 20;

export type StaticCheckCode = "empty" | "too_long" | "syntax" | "shape" | "forbidden_identifier" | "forbidden_string" | "forbidden_syntax";
export interface StaticCheckDiagnostic {
  code: StaticCheckCode;
  message: string;
  line: number;
  column: number;
}
export type StaticCheckResult = { ok: true } | { ok: false; diagnostics: StaticCheckDiagnostic[] };

interface AstNode {
  type: string;
  name?: string;
  value?: unknown;
  loc?: { start: { line: number; column: number } } | null;
  [key: string]: unknown;
}

const fail = (diagnostics: StaticCheckDiagnostic[]): StaticCheckResult => ({ ok: false, diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS) });
const one = (code: StaticCheckCode, message: string, line = 1, column = 1): StaticCheckResult => fail([{ code, message, line, column }]);

function parseAs(source: string, sourceType: "script" | "module"): { ok: true; ast: AstNode } | { ok: false; error: unknown } {
  try {
    const ast = acorn.parse(source, { ecmaVersion: 2022, sourceType, locations: true, allowReturnOutsideFunction: sourceType === "module" });
    return { ok: true, ast: ast as unknown as AstNode };
  } catch (error) {
    return { ok: false, error };
  }
}

/** Iterative walk over every node (no recursion, so deeply nested code cannot overflow the stack). */
function walk(root: unknown, visit: (node: AstNode) => void): void {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const value = stack.pop();
    if (Array.isArray(value)) {
      for (const item of value) stack.push(item);
    } else if (value !== null && typeof value === "object") {
      const node = value as Record<string, unknown>;
      if (typeof node.type === "string") visit(node as AstNode);
      for (const key of Object.keys(node)) {
        if (key === "loc") continue;
        const child = node[key];
        if (child !== null && typeof child === "object") stack.push(child);
      }
    }
  }
}

const position = (node: AstNode, firstLineOffset: number) => {
  const start = node.loc?.start;
  if (!start) return { line: 1, column: 1 };
  return { line: start.line, column: (start.line === 1 ? start.column - firstLineOffset : start.column) + 1 };
};

function syntaxDiagnostic(error: unknown, firstLineOffset: number): StaticCheckDiagnostic {
  const e = error as { message?: string; loc?: { line: number; column: number } };
  const message = String(e?.message ?? "The code could not be parsed.").replace(/\s*\(\d+:\d+\)$/, "");
  const line = e?.loc?.line ?? 1;
  const column = (line === 1 ? (e?.loc?.column ?? 0) - firstLineOffset : (e?.loc?.column ?? 0)) + 1;
  return { code: "syntax", message: `Syntax error: ${message}`, line, column: Math.max(1, column) };
}

function inspect(ast: AstNode, firstLineOffset: number): StaticCheckDiagnostic[] {
  const found: StaticCheckDiagnostic[] = [];
  const add = (node: AstNode, code: StaticCheckCode, message: string) => found.push({ code, message, ...position(node, firstLineOffset) });
  walk(ast, (node) => {
    if (node.type === "Identifier" && typeof node.name === "string" && FORBIDDEN.has(node.name)) {
      add(node, "forbidden_identifier", `The identifier "${node.name}" is not allowed in ForgeCode.`);
    } else if (node.type === "Literal" && typeof node.value === "string" && node.value.includes(FORBIDDEN_STRING)) {
      add(node, "forbidden_string", `A string containing "${FORBIDDEN_STRING}" is not allowed in ForgeCode.`);
    } else if (node.type === "TemplateElement") {
      const cooked = (node.value as { cooked?: string | null } | undefined)?.cooked;
      if (typeof cooked === "string" && cooked.includes(FORBIDDEN_STRING)) add(node, "forbidden_string", `A string containing "${FORBIDDEN_STRING}" is not allowed in ForgeCode.`);
    } else if (node.type === "WithStatement") {
      add(node, "forbidden_syntax", 'The "with" statement is not allowed in ForgeCode.');
    } else if (MODULE_NODES.has(node.type)) {
      add(node, "forbidden_syntax", node.type.startsWith("Export") ? "export is not allowed in ForgeCode." : "import is not allowed in ForgeCode.");
    } else if (node.type === "MetaProperty") {
      add(node, "forbidden_syntax", "import.meta is not allowed in ForgeCode.");
    }
  });
  return found.sort((a, b) => a.line - b.line || a.column - b.column);
}

/** Checks ForgeCode (the body of a function). Never executes it. */
export function checkForgeCode(code: unknown): StaticCheckResult {
  if (typeof code !== "string" || code.trim() === "") return one("empty", "ForgeCode must be non-empty text.");
  if (code.length > LIMITS.forge.codeMaxChars) return one("too_long", `ForgeCode is ${code.length} characters; the limit is ${LIMITS.forge.codeMaxChars}.`);

  const wrapped = parseAs(`${PREFIX}${code}\n})`, "script");
  if (!wrapped.ok) {
    // import/export are syntax errors inside a function body: parse as a module to report them by name.
    const asModule = parseAs(code, "module");
    if (asModule.ok) {
      const found = inspect(asModule.ast, 0).filter((d) => d.code === "forbidden_syntax");
      if (found.length > 0) return fail(found);
    }
    return fail([syntaxDiagnostic(wrapped.error, PREFIX.length)]);
  }

  // The code must be exactly one function body: it cannot close the wrapper early and add statements of its own.
  const body = wrapped.ast.body as AstNode[];
  const only = body.length === 1 ? body[0] : null;
  const expression = only && only.type === "ExpressionStatement" ? (only.expression as AstNode) : null;
  if (!expression || expression.type !== "FunctionExpression") {
    return one("shape", "ForgeCode must be only the body of a function (do not close or wrap it yourself).");
  }

  const found = inspect(wrapped.ast, PREFIX.length);
  return found.length > 0 ? fail(found) : { ok: true };
}

/** One readable line per diagnostic, for retry prompts. */
export function staticCheckProblems(result: StaticCheckResult): string[] {
  return result.ok ? [] : result.diagnostics.map((d) => `ForgeCode line ${d.line}: ${d.message}`);
}
