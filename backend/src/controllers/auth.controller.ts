import { AuthRequest, IToken } from "../types";
import { Request, Response } from "express";
import jwt from "jsonwebtoken";
import {
  addNewUser,
  checkUserDataExists,
  checkUserExists,
  getUserResetToken,
} from "../services/auth.service";
import bcrypt from "bcrypt";
import crypto from "crypto";
import { findClub, getClubId } from "../services/club.service";

const generateToken = ({ id, role, clubId }: IToken): string => {
  return jwt.sign({ id, role, clubId }, process.env.JWT_SECRET!, {
    expiresIn: "7d",
  });
};

// Centralizes cookie options so register/login/logout always agree on them.
// httpOnly stops frontend JS from ever touching the token (XSS protection).
// sameSite: "lax" is fine for same-site dev (localhost:3000 -> localhost:5000);
// revisit if frontend and backend ever end up on different top-level domains.
const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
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

// POST /auth/forgot-password
export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        status: "error",
        error: { code: "VALIDATION_ERROR", message: "Email is required" },
      });
    }

    const user = await checkUserExists(email);

    if (!user) {
      return res.status(200).json({
        status: "success",
        message:
          "If an account exists with this email, a reset link has been sent",
      });
    }

    const resetToken = crypto.randomBytes(32).toString("hex");

    user.resetPasswordToken = resetToken;
    user.resetPasswordTokenExpiry = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    // await sendPasswordResetEmail(email, resetToken);
    // TODO: sendPasswordResetEmail

    // This return was commented out before, so a valid request here used to
    // hang forever with no response sent at all — fixed by actually sending it.
    return res.status(200).json({
      status: "success",
      message:
        "If an account exists with this email, a reset link has been sent",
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

// PATCH /auth/reset-password
export const resetPassword = async (req: Request, res: Response) => {
  try {
    const token = req.query.token as string;
    const { password } = req.body;

    if (!token) {
      return res.status(400).json({
        status: "error",
        error: { code: "VALIDATION_ERROR", message: "Token is required" },
      });
    }

    if (!password || password.length < 6) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "PASSWORD_GT_6",
          message: "Password must be at least 6 characters",
        },
      });
    }

    // find user with this token
    const user = await getUserResetToken(token);

    if (!user) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "INVALID_TOKEN",
          message: "Invalid or expired reset link",
        },
      });
    }

    // check token hasn't expired
    if (user.resetPasswordTokenExpiry! < new Date()) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "TOKEN_EXPIRED",
          message: "Reset link has expired",
        },
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    user.passwordHash = hashedPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordTokenExpiry = undefined;
    await user.save();

    return res.status(200).json({
      status: "success",
      message: "Password reset successfully. You can now log in.",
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
