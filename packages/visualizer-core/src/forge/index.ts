/* R4-MANAGED: public surface of the ForgeCode runtime. run-local is intentionally NOT exported (tests only). */
export { FORGE_LIMITS } from "./limits";
export type { ForgeLimits } from "./limits";
export { buildOpTable, FORGE_REGISTRATIONS } from "./op-table";
export { buildRecorderRuntimeSource, RECORDER_RUNTIME_SOURCE } from "./recorder.runtime";
export { scriptFromEntries } from "./script";
export { validateForgeEntries } from "./validate-entries";
export type { ForgeEntriesCheck } from "./validate-entries";
export type {
  ForgeEntry,
  ForgeError,
  ForgeErrorCode,
  ForgeFrameRequest,
  ForgeFrameResponse,
  ForgeMessageEntry,
  ForgeOpEntry,
  ForgeOpTable,
  ForgeRunRequest,
  ForgeRunResult,
  ForgeRunSuccess,
} from "./types";
