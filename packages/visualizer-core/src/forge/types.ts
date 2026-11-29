/* R4-MANAGED: ForgeCode contracts. Types only. */

/** { canonicalStructure: { operationName: [argument names in positional order] } } */
export type ForgeOpTable = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;

/** One operation, in the exact shape the existing script compiler reads. `ds` only on the first entry of an id. */
export interface ForgeOpEntry {
  step: number;
  id: string;
  ds?: string;
  op: string;
  [argument: string]: unknown;
}
export interface ForgeMessageEntry {
  step: number;
  message: string;
}
export type ForgeEntry = ForgeOpEntry | ForgeMessageEntry;

export type ForgeErrorCode = "timeout" | "limit" | "runtime" | "operation" | "protocol" | "sandbox" | "empty" | "invalid_input";
export interface ForgeError {
  ok: false;
  code: ForgeErrorCode;
  message: string;
}
export interface ForgeRunSuccess {
  ok: true;
  entries: ForgeEntry[];
  stepCount: number;
}
export type ForgeRunResult = ForgeRunSuccess | ForgeError;

export interface ForgeRunRequest {
  /** A JavaScript function body (ES2022). It receives viz, inputs and console. */
  code: string;
  inputs: Record<string, unknown>;
  timeoutMs?: number;
}

/** Parent -> iframe. */
export interface ForgeFrameRequest {
  id: string;
  code: string;
  inputs: Record<string, unknown>;
  opTable: ForgeOpTable;
}
/** Iframe -> parent. */
export type ForgeFrameResponse =
  | { id: string; type: "done"; entries: unknown[] }
  | { id: string; type: "error"; message: string; code?: ForgeErrorCode };
