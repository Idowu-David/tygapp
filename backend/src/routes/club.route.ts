import { Router } from "express";
import { requireRole } from "../middlewares/requireRole";
import { authenticate } from "../middlewares/authenticate";
import {
  addNewClub,
  editClub,
  getCurrentClub,
  setCurrentBook,
} from "../controllers/club.controller";

const router = Router();

router.get("/current", authenticate, requireRole("admin"), getCurrentClub);
router.post("/", authenticate, requireRole("admin"), addNewClub);
router.patch("/current-book", authenticate, requireRole("admin"), setCurrentBook);
router.patch("/", authenticate, requireRole("admin"), editClub);

export default router;
