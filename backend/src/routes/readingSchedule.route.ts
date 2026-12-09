import { Router } from "express";
import {
  create,
  getCurrent,
  getById,
  list,
  update,
  publish,
  close,
} from "../controllers/readingSchedule.controller";
import { authenticate } from "../middlewares/authenticate";

const router = Router();

// Every route is authenticated. Leader/admin checks for the write routes
// happen inside the controller (isLeader), which returns 403 for members.
// "/current" must stay above "/:id" or Express would treat "current" as an id.
router.get("/current", authenticate, getCurrent);
router.get("/", authenticate, list);
router.get("/:id", authenticate, getById);
router.post("/", authenticate, create);
router.patch("/:id", authenticate, update);
router.patch("/:id/publish", authenticate, publish);
router.patch("/:id/close", authenticate, close);

export default router;
