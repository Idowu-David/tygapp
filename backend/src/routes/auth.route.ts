import Router from "express";
import {
  forgotPassword,
  login,
  register,
  resetPassword,
} from "../controllers/auth.controller";

const router = Router();

import { logout } from "../controllers/auth.controller";
import { authenticate } from '../middlewares/authenticate';

// router.get("/me", authenticate, getMe);
router.post("/register", register);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.patch("/reset-password", resetPassword);
router.post("/logout", logout);

export default router;
