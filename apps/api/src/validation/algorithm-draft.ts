/* R9-MANAGED */
import { DraftAlgorithmRequestSchema, type DraftAlgorithmRequest } from "@algoforge/contracts";
import { badRequestFromZod } from "./common";

export function parseDraftAlgorithmRequest(value: unknown): DraftAlgorithmRequest {
  const result = DraftAlgorithmRequestSchema.safeParse(value);
  if (!result.success) throw badRequestFromZod(result.error, "Invalid draft request.");
  return result.data;
}
