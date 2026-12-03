/* R10-MANAGED: learning path contracts. */
import { z } from "zod";
import { AlgorithmSummarySchema } from "./algorithms";
import { IsoDateTimeSchema, listResponse } from "./common";

export const PathSlugSchema = z.string().min(1).max(100).regex(/^[a-z0-9-]+$/);
export const PathSlugParamsSchema = z.object({ slug: PathSlugSchema });

export const PathCategorySchema = z.object({ id: z.string(), label: z.string() });

export const PathSummarySchema = z.object({
  id: z.string(),
  slug: PathSlugSchema,
  title: z.string(),
  description: z.string(),
  algorithmCount: z.number().int().min(0),
  /** The categories of the path's algorithms, in order of first appearance. */
  categories: z.array(PathCategorySchema),
  updatedAt: IsoDateTimeSchema,
});

/** An algorithm in a path: the usual summary plus its place in the path. */
export const PathItemSchema = AlgorithmSummarySchema.extend({
  position: z.number().int().min(1),
  note: z.string().nullable(),
});

export const PathDetailSchema = PathSummarySchema.extend({ items: z.array(PathItemSchema) });
export const PathListResponseSchema = listResponse(PathSummarySchema);

export type PathSummary = z.infer<typeof PathSummarySchema>;
export type PathItem = z.infer<typeof PathItemSchema>;
export type PathDetail = z.infer<typeof PathDetailSchema>;
export type PathListResponse = z.infer<typeof PathListResponseSchema>;
