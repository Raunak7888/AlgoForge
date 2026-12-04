/* R4-MANAGED: Vitest helper. Evaluates the SAME RECORDER_RUNTIME_SOURCE with new Function.
 * Never import this from production code: it is not exported by the package index. */
import { buildOpTable } from "./op-table";
import { RECORDER_RUNTIME_SOURCE } from "./recorder.runtime";
import type { ForgeEntry, ForgeOpTable, ForgeRunResult } from "./types";

export type VizProxy = Record<string, (...args: unknown[]) => unknown>;

export interface RecorderApi {
  viz: VizProxy;
  finish(): ForgeEntry[];
  failure(): Error | null;
  stepCount(): number;
}

export interface LoadedRuntime {
  createRecorder(opTable: ForgeOpTable): RecorderApi;
  runForgeCode(opTable: ForgeOpTable, code: string, inputs: Record<string, unknown>): ForgeRunResult;
  ForgeLimitError: new (message: string) => Error;
  ForgeOpError: new (message: string, code?: string) => Error;
}

export function loadRuntime(source: string = RECORDER_RUNTIME_SOURCE): LoadedRuntime {
  const factory = new Function("return " + source)() as () => LoadedRuntime;
  return factory();
}

/** Runs ForgeCode exactly as the sandbox worker does (same runForgeCode), returning the same result shape. */
export function runLocal(code: string, inputs: Record<string, unknown> = {}, source: string = RECORDER_RUNTIME_SOURCE): ForgeRunResult {
  return loadRuntime(source).runForgeCode(buildOpTable(), code, inputs);
}
