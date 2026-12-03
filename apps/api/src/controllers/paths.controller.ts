/* R10-MANAGED */
import { Request, Response } from "express";
import { PathSlugParamsSchema, type PathListResponse } from "@algoforge/contracts";
import { pathsService } from "../services/paths/paths.service";
import { asyncHandler } from "../utils/async-handler";
import { badRequestFromZod } from "../validation/common";

class PathsController {
  list = asyncHandler(async (_req: Request, res: Response) => {
    const body: PathListResponse = { data: await pathsService.list() };
    res.json(body);
  });

  getBySlug = asyncHandler(async (req: Request, res: Response) => {
    const parsed = PathSlugParamsSchema.safeParse({ slug: req.params.slug });
    if (!parsed.success) throw badRequestFromZod(parsed.error, "Invalid learning path slug.");
    res.json(await pathsService.getBySlug(parsed.data.slug));
  });
}

export const pathsController = new PathsController();
