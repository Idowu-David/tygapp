import { Response, Router } from "express";
import { authenticate } from "../middlewares/authenticate";
import { AuthRequest } from "../types";
import { AppError, sendError } from "../utils/AppError";
import {
  listNotifications,
  markAllRead,
} from "../services/notification.service";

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

export default router;
