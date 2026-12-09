import { Router } from "express";
import {
  getMine,
  getPending,
  review,
  submit,
} from "../controllers/submission.controller";
import { authenticate } from "../middlewares/authenticate";
import { requireRole } from "../middlewares/requireRole";

const router = Router();

// "/pending" must stay above any "/:id"-style route.
router.get("/pending", authenticate, requireRole("leader"), getPending);
router.get("/schedule/:scheduleId", authenticate, getMine);
router.post("/", authenticate, submit);
router.post("/:id/review", authenticate, requireRole("leader"), review);

export default router;
