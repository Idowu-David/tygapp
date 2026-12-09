import { Router } from "express";
import {
  forgotPassword,
  login,
  logout,
  register,
  resetPassword,
} from "../controllers/auth.controller";
import { getMe } from "../controllers/profile.controller";
import { authenticate } from "../middlewares/authenticate";

const router = Router();

// The one and only getMe (profile.controller.ts), protected by authenticate.
router.get("/me", authenticate, getMe);
router.post("/register", register);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.patch("/reset-password", resetPassword);
router.post("/logout", logout);

export default router;
