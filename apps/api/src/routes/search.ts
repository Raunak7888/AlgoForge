/* R10-MANAGED: search has its own rate-limit scope, separate from the catalog's. */
import { Router } from "express";
import { searchController } from "../controllers/search.controller";
import { env } from "../config/env";
import { optionalAuth } from "../middleware/auth";
import { generalRateLimiter } from "../middleware/rate-limit";

const router = Router();

router.get(
  "/",
  optionalAuth,
  generalRateLimiter({ scope: "search", limitPerMinute: env.redis.searchRateLimitPerMinute }),
  searchController.search,
);

export default router;
