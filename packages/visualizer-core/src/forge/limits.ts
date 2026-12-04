/* R4-MANAGED: ForgeCode run limits. Reuses the compiler and contract limits so nothing can contradict them. */
import { LIMITS as CONTRACT_LIMITS } from "@algoforge/contracts/src/limits";
import { LIMITS as COMPILER_LIMITS } from "../script/compile";
import { MAX_MESSAGE_LENGTH } from "../script/normalize";

export const FORGE_LIMITS = {
  /** Operations AND messages together: the compiler counts both as script entries (compile.ts, LIMITS.entries). */
  operations: COMPILER_LIMITS.entries,
  steps: COMPILER_LIMITS.steps,
  operationsPerStep: COMPILER_LIMITS.beatsPerStep,
  messageChars: MAX_MESSAGE_LENGTH,
  instances: COMPILER_LIMITS.instances,
  /** The pretty-printed script must fit what the compiler and the API accept. */
  scriptChars: CONTRACT_LIMITS.script.maxChars,
  codeChars: CONTRACT_LIMITS.code.maxChars,
  inputsChars: 100_000,
  /** One operation argument: nesting depth and number of values. */
  argDepth: 8,
  argNodes: 2_000,
  errorChars: 500,
} as const;

export type ForgeLimits = { readonly [K in keyof typeof FORGE_LIMITS]: number };
