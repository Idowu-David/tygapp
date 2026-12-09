import { Router } from "express";
import { getTeams } from "../controllers/profile.controller";
import { authenticate } from "../middlewares/authenticate";

const router = Router();

// GET /me lives on the auth router (GET /api/auth/me) — it was also declared
// here without authenticate, which is why it was removed.
router.get("/teams", authenticate, getTeams);

export default router;
