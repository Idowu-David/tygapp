import { Router } from "express";
import {
  dismiss,
  getMessages,
  getReports,
  getRooms,
  postMessage,
  removeMessage,
  report,
} from "../controllers/chat.controller";
import { authenticate } from "../middlewares/authenticate";
import { requireRole } from "../middlewares/requireRole";

const router = Router();

// Members
router.get("/rooms", authenticate, getRooms);
router.get("/rooms/:roomId/messages", authenticate, getMessages);
router.post("/rooms/:roomId/messages", authenticate, postMessage);
router.delete("/messages/:id", authenticate, removeMessage); // own, or any for leaders
router.post("/messages/:id/report", authenticate, report);

// Leaders
router.get("/reports", authenticate, requireRole("leader"), getReports);
router.patch(
  "/reports/:id/dismiss",
  authenticate,
  requireRole("leader"),
  dismiss,
);

export default router;
