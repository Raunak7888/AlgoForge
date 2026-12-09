import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { cleanupSessions } from "../services/session-cleanup.service";

const router = Router();

// Vercel Cron sends: Authorization: Bearer <CRON_SECRET>
router.get("/session-cleanup", async (req, res, next) => {
  const secret = process.env.CRON_SECRET ?? "";
  const given = req.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const ok =
    secret.length > 0 &&
    given.length === expected.length &&
    timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) {
    res.status(401).json({ status: "unauthorized" });
    return;
  }
  try {
    res.json({ deleted: await cleanupSessions() });
  } catch (err) {
    next(err);
  }
});

export default router;
