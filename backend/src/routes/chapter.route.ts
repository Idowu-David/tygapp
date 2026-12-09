import { Router } from "express";
import {
  addChapter,
  getBookHistory,
  getReadingLog,
  logDailyReading,
} from "../controllers/chapter.controller";
import { authenticate } from "../middlewares/authenticate";
import { requireRole } from "../middlewares/requireRole";

const router = Router();

// The current week's schedule and closing a schedule moved to
// /api/reading-schedule (see readingSchedule.route.ts).
router.get("/", authenticate, getBookHistory);
router.post("/", authenticate, requireRole("admin"), addChapter);
router.get("/:id/reading", authenticate, getReadingLog);
router.post("/:id/reading/daily", authenticate, logDailyReading);

export default router;
