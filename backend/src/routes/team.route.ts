import { Router } from "express";
import {
  assignMember,
  getMine,
  getTeams,
  patchTeam,
} from "../controllers/team.controller";
import { authenticate } from "../middlewares/authenticate";
import { requireRole } from "../middlewares/requireRole";

const router = Router();

// Team grouping is the admin's job; members only see their own team.
router.get("/mine", authenticate, getMine);
router.get("/", authenticate, requireRole("admin"), getTeams);
router.patch("/:id", authenticate, requireRole("admin"), patchTeam);
router.put("/members/:userId", authenticate, requireRole("admin"), assignMember);

export default router;
