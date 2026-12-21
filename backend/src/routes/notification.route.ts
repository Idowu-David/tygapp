import { Response, Router } from "express";
import { authenticate } from "../middlewares/authenticate";
import { AuthRequest } from "../types";
import { AppError, sendError } from "../utils/AppError";
import {
  listNotifications,
  markAllRead,
} from "../services/notification.service";
import {
  pushEnabled,
  removeSubscription,
  saveSubscription,
} from "../services/push.service";
import { z } from "zod";
import { env } from "../config/env";

const router = Router();

function userIdOf(req: AuthRequest) {
  if (!req.user?.id) {
    throw new AppError("UNAUTHENTICATED", "You must be logged in.", 401);
  }
  return req.user.id;
}

// GET /notifications -> { unread, items } (newest 30)
router.get("/", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const data = await listNotifications(userIdOf(req));
    return res.status(200).json({ status: "success", data });
  } catch (err) {
    return sendError(res, err);
  }
});

// POST /notifications/read -> marks all of the caller's notifications read
router.post("/read", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    await markAllRead(userIdOf(req));
    return res.status(200).json({ status: "success", data: { unread: 0 } });
  } catch (err) {
    return sendError(res, err);
  }
});

// --- phone notifications (Web Push) ---

const subscriptionSchema = z.object({
  endpoint: z.url().max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
});

// GET /notifications/push/key -> { key } (null when push isn't set up). The
// public half of the VAPID pair; it's safe to share, and serving it here
// means the frontend needs no extra setting.
router.get("/push/key", (_req, res: Response) => {
  return res.status(200).json({
    status: "success",
    data: { key: pushEnabled ? env.VAPID_PUBLIC_KEY : null },
  });
});

// POST /notifications/push/subscribe  body: the browser's PushSubscription
router.post(
  "/push/subscribe",
  authenticate,
  async (req: AuthRequest, res: Response) => {
    try {
      if (!pushEnabled) {
        throw new AppError("PUSH_DISABLED", "Phone notifications aren't set up yet.", 503);
      }
      const parsed = subscriptionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError("VALIDATION_ERROR", "That subscription isn't valid.", 400);
      }
      await saveSubscription(userIdOf(req), parsed.data);
      return res.status(200).json({ status: "success", data: { subscribed: true } });
    } catch (err) {
      return sendError(res, err);
    }
  },
);

// POST /notifications/push/unsubscribe  body: { endpoint }
router.post(
  "/push/unsubscribe",
  authenticate,
  async (req: AuthRequest, res: Response) => {
    try {
      const endpoint = z.string().max(2000).safeParse(req.body?.endpoint);
      if (endpoint.success) await removeSubscription(userIdOf(req), endpoint.data);
      return res.status(200).json({ status: "success", data: { subscribed: false } });
    } catch (err) {
      return sendError(res, err);
    }
  },
);

export default router;
