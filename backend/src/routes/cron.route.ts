import { Request, Response, Router } from "express";
import { timingSafeEqual } from "crypto";
import { env } from "../config/env";
import { sendDeadlineReminders } from "../services/reminder.service";

// Jobs an outside scheduler triggers (GitHub Actions or cron-job.org): the
// free Render server sleeps, so it can't keep its own timer. Every call must
// carry "Authorization: Bearer <CRON_SECRET>".
const router = Router();

function authorized(req: Request) {
  if (!env.CRON_SECRET) return false;
  const given = Buffer.from(req.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

// POST /api/cron/reminders -> { weeks, reminded }
router.post("/reminders", async (req: Request, res: Response) => {
  if (!authorized(req)) {
    return res.status(401).json({
      status: "error",
      error: { code: "UNAUTHENTICATED", message: "Bad or missing cron secret." },
    });
  }
  try {
    const data = await sendDeadlineReminders();
    return res.status(200).json({ status: "success", data });
  } catch (err) {
    console.error(`Deadline reminders failed: ${err}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
});

export default router;
