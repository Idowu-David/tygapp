import { Router } from "express";
import {
  getMembers,
  updateRole,
  updateStatus,
} from "../controllers/member.controller";
import { authenticate } from "../middlewares/authenticate";
import { requireRole } from "../middlewares/requireRole";

const router = Router();

// Finer rules (leaders may only mute/unmute plain members; nobody changes
// themselves or an admin) live in member.service.ts.
router.get("/", authenticate, requireRole("leader"), getMembers);
router.patch("/:id/status", authenticate, requireRole("leader"), updateStatus);
router.patch("/:id/role", authenticate, requireRole("admin"), updateRole);

export default router;
