import { Router } from "express";
import { leaderboard } from "../controllers/leaderboard.controller";
import { authenticate } from "../middlewares/authenticate";

const router = Router();

router.get("/", authenticate, leaderboard);

export default router;
