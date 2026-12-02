/* R9-MANAGED: POST /api/admin/algorithms/draft. No business logic here; the service does the work. */
import { Request, Response } from "express";
import type { AlgorithmDraftResponse } from "@algoforge/contracts";
import { algorithmDraftService } from "../services/algorithm/draft.service";
import { AUDIT_ACTIONS, auditService } from "../services/audit.service";
import { asyncHandler } from "../utils/async-handler";
import { parseDraftAlgorithmRequest } from "../validation/algorithm-draft";

class AlgorithmDraftController {
  create = asyncHandler(async (req: Request, res: Response) => {
    const input = parseDraftAlgorithmRequest(req.body);
    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });
    const body: AlgorithmDraftResponse = await algorithmDraftService.draft(req.auth!.user.id, input, controller.signal);
    await auditService.recordFromRequest(req, AUDIT_ACTIONS.ALGORITHM_DRAFT, { type: "algorithm" }, { name: input.name, categoryId: input.categoryId, slug: body.draft.slug });
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(body);
  });
}

export const algorithmDraftController = new AlgorithmDraftController();
