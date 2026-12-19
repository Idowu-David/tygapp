import { AuthRequest, IToken } from "../types";
import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import {
  addNewUser,
  checkUserDataExists,
  checkUserExists,
  getUserResetToken,
  hashResetToken,
} from "../services/auth.service";
import bcrypt from "bcrypt";
import crypto from "crypto";
import { findClub, getClubId } from "../services/club.service";
import User from "../models/User";
import { env } from "../config/env";
import { sendPasswordResetEmail } from "../utils/mailer";

const generateToken = ({ id, role, clubId }: IToken): string => {
  return jwt.sign({ id, role, clubId }, process.env.JWT_SECRET!, {
    expiresIn: "7d",
  });
};

// Centralizes cookie options so register/login/logout always agree on them.
// httpOnly stops frontend JS from ever touching the token (XSS protection).
// In dev, frontend and API are both on localhost, so "lax" works over http.
// In production the frontend (vercel.app) and API (onrender.com) are
// different sites: browsers only send the cookie cross-site when it is
// sameSite "none", and "none" requires secure (https). CORS still limits
// which origin may make credentialed requests (WEB_ORIGIN).
const isProd = process.env.NODE_ENV === "production";
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProd,
  sameSite: (isProd ? "none" : "lax") as "none" | "lax",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days — matches the JWT's expiresIn
};

//  POST /auth/register
export const register = async (req: Request, res: Response) => {
  try {
    const {
      firstName,
      lastName,
      email,
      password,
      // avatarColor,
      joinCode,
      nickname,
    } = req.body;

    // joinCode must be checked here: getClubId({ joinCode: undefined }) is
    // turned into the empty filter {} by Mongoose and matches the first club.
    if (!firstName || !lastName || !email || !password || !joinCode) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "INCOMPLETE",
          message:
            "firstname, lastname, email, joinCode and password are compulsory",
        },
      });
    }

    // Same rule as password reset; the signup form checks it too, but the
    // API must not rely on that.
    if (typeof password !== "string" || password.length < MIN_PASSWORD) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "VALIDATION_ERROR",
          message: `Password must be at least ${MIN_PASSWORD} characters`,
        },
      });
    }

    const existingUser = await checkUserExists(email);

    if (existingUser) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "CONFLICT",
          message: "User email already exists",
        },
      });
    }

    const club = await getClubId(joinCode);

    if (!club) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "VALIDATION_ERROR",
          message: "Club does not exist",
        },
      });
    }

    const clubId = club._id;

    const passwordHash = await bcrypt.hash(password, 10);

    const newUser = await addNewUser(
      firstName,
      lastName,
      email,
      passwordHash,
      "red",
      clubId,
      nickname,
    );

    if (!newUser) {
      return res.status(404).json({
        status: "error",
        error: {
          code: "REGISTRATION_ERROR",
          message: "User registration error occured",
        },
      });
    }

    const token = generateToken({
      id: newUser._id.toString(),
      role: newUser.role,
      clubId,
    });

    // This is the missing piece: without setting this cookie, the frontend
    // has no way to stay logged in past this one response. credentials:
    // "include" on the frontend's fetch calls only works because this cookie
    // now exists for the browser to send back automatically.
    res.cookie("token", token, COOKIE_OPTIONS);

    return res.status(201).json({
      status: "success",
      message: "User account created successfully.",
      data: {
        id: newUser._id.toString(),
        firstName: newUser.firstName,
        lastName: newUser.lastName,
        email: newUser.email,
        role: newUser.role,
      },
    });
  } catch (error) {
    return res.status(400).json({
      status: "error",
      error: {
        code: "SERVER_ERROR",
        message: `An error occured: ${error}`,
      },
    });
  }
};

// POST /auth/login
export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "EMAIL_AND_PASSWORD_REQUIRED",
          message: "input email and password",
        },
      });
    }

    const user = await checkUserDataExists(email);

    if (!user) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "USER_NOT_EXISTS",
          message: "User email does not exist",
        },
      });
    }

    const passwordCheck = await bcrypt.compare(password, user.passwordHash);

    if (!passwordCheck) {
      return res.status(401).json({
        status: "error",
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Password is incorrect",
        },
      });
    }

    // Checked after the password so this does not reveal account state to
    // someone who only knows the email.
    if (user.status === "deactivated") {
      return res.status(403).json({
        status: "error",
        error: {
          code: "ACCOUNT_DEACTIVATED",
          message: "This account has been deactivated. Speak to a club leader.",
        },
      });
    }

    const club = await findClub(user.clubId);

    if (!club) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "CLUB_ID_ERROR",
          message: "Club does not exist",
        },
      });
    }

    const clubId = club?._id;

    const token = generateToken({
      id: user._id.toString(),
      role: user.role,
      clubId,
    });

    res.cookie("token", token, COOKIE_OPTIONS);

    return res.status(200).json({
      status: "success",
      message: "User Login successful",
      data: {
        id: user._id.toString(),
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    return res.status(400).json({
      status: "error",
      error: {
        code: "SERVER_ERROR",
        message: `An error occured: ${error}`,
      },
    });
  }
};

// GET /auth/me now lives in profile.controller.ts instead (it already
// fetches getUserStats() alongside the user, which Home/Profile need). This
// version has been removed so there's only one getMe to maintain — see
// auth.routes.ts, which now imports getMe from profile.controller.ts.

// POST /auth/logout
// Clearing the cookie is the whole job — there's no server-side session
// store to invalidate yet (the JWT itself stays valid until it expires).
export const logout = async (_req: Request, res: Response) => {
  res.clearCookie("token", COOKIE_OPTIONS);
  return res.status(200).json({
    status: "success",
    message: "Logged out",
  });
};

// Password reset
// 1. POST /auth/forgot-password { email }
//    Always answers the same 200, whether or not the email has an account,
//    so the form can't be used to find out who is a member.
//    Emails a link to WEB_ORIGIN/reset-password?token=... valid for 30 min.
//    Only a hash of the token is stored. Asking again within a minute is
//    answered but sends nothing, so the form can't be used to spam an inbox.
// 2. PATCH /auth/reset-password { token, password }
//    Sets the new password, burns the token, and sets passwordChangedAt,
//    which signs the account out of every existing session.
const RESET_MINUTES = 30;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MIN_PASSWORD = 8;

const FORGOT_REPLY = {
  status: "success",
  message: "If an account exists with this email, a reset link has been sent",
  data: null,
};

// POST /auth/forgot-password
export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const email =
      typeof req.body?.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!email) {
      return res.status(400).json({
        status: "error",
        error: { code: "VALIDATION_ERROR", message: "Email is required" },
      });
    }

    const user = await User.findOne({ email }).select(
      "+resetPasswordTokenExpiry firstName email status",
    );

    // Unknown or deactivated: same reply, nothing sent.
    if (!user || user.status === "deactivated") {
      return res.status(200).json(FORGOT_REPLY);
    }

    // The previous token's issue time is its expiry minus the lifetime.
    const lastIssued = user.resetPasswordTokenExpiry
      ? user.resetPasswordTokenExpiry.getTime() - RESET_MINUTES * 60 * 1000
      : 0;
    if (Date.now() - lastIssued < RESEND_COOLDOWN_MS) {
      return res.status(200).json(FORGOT_REPLY);
    }

    const resetToken = crypto.randomBytes(32).toString("hex");
    user.resetPasswordToken = hashResetToken(resetToken);
    user.resetPasswordTokenExpiry = new Date(
      Date.now() + RESET_MINUTES * 60 * 1000,
    );
    await user.save();

    const resetUrl = `${env.WEB_ORIGIN}/reset-password?token=${resetToken}`;
    try {
      await sendPasswordResetEmail(
        user.email,
        user.firstName,
        resetUrl,
        RESET_MINUTES,
      );
    } catch (mailError) {
      // Don't tell the client (that would reveal the account exists); log
      // it so a broken SMTP setup is visible to whoever runs the server.
      console.error(`Password reset email failed: ${mailError}`);
    }

    return res.status(200).json(FORGOT_REPLY);
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// PATCH /auth/reset-password
export const resetPassword = async (req: Request, res: Response) => {
  try {
    // Body first; ?token= still accepted for older links.
    const token =
      (typeof req.body?.token === "string" && req.body.token) ||
      (typeof req.query.token === "string" && req.query.token) ||
      "";
    const password = req.body?.password;

    if (!token) {
      return res.status(400).json({
        status: "error",
        error: { code: "VALIDATION_ERROR", message: "Token is required" },
      });
    }

    if (typeof password !== "string" || password.length < MIN_PASSWORD) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "VALIDATION_ERROR",
          message: `Password must be at least ${MIN_PASSWORD} characters`,
        },
      });
    }

    const user = await getUserResetToken(token);

    if (
      !user ||
      !user.resetPasswordTokenExpiry ||
      user.resetPasswordTokenExpiry < new Date()
    ) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "INVALID_TOKEN",
          message: "This reset link is invalid or has expired. Ask for a new one.",
        },
      });
    }

    user.passwordHash = await bcrypt.hash(password, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordTokenExpiry = undefined;
    user.passwordChangedAt = new Date();
    await user.save();

    return res.status(200).json({
      status: "success",
      message: "Password reset successfully. You can now log in.",
      data: null,
    });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};
