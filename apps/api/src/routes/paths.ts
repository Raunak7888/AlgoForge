/* R10-MANAGED: public, read-only. Only published paths are ever returned. */
import { Router } from "express";
import { pathsController } from "../controllers/paths.controller";

const router = Router();

router.get("/", pathsController.list);
router.get("/:slug", pathsController.getBySlug);

export default router;
