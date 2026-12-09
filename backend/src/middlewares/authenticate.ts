// src/middlewares/authenticate.ts
import { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { AuthRequest, IToken } from "../types";
import User from "../models/User";

// Runs before any protected route (GET /auth/me, and anything else that
// needs to know who's asking). Reads the JWT from the httpOnly cookie that
// register/login now set, verifies it, and attaches the decoded payload
// ({ id, role, clubId }) to req.user for the route handler to use.
//
// This is written as plain middleware (not using asyncHandler/AppError) to
// match the try/catch style the rest of auth.controller.ts already uses.
// If you later move auth.controller.ts over to the AppError + asyncHandler
// pattern, convert this at the same time so error handling stays consistent.
//
// The token only proves who the caller is. Role, status and club are read
// fresh from the database on every request, so promoting, demoting or
// deactivating someone takes effect immediately instead of whenever their
// 7-day token happens to expire.
export async function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  const token = req.cookies?.token;

  if (!token) {
    return res.status(401).json({
      status: "error",
      error: {
        code: "UNAUTHENTICATED",
        message: "You must be logged in.",
      },
    });
  }

  let decoded: IToken;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET!) as IToken;
  } catch {
    return res.status(401).json({
      status: "error",
      error: {
        code: "UNAUTHENTICATED",
        message: "Your session has expired. Please log in again.",
      },
    });
  }

  try {
    const user = await User.findById(decoded.id)
      .select("role status clubId")
      .lean();

    if (!user) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    if (user.status === "deactivated") {
      return res.status(401).json({
        status: "error",
        error: {
          code: "ACCOUNT_DEACTIVATED",
          message: "This account has been deactivated. Speak to a club leader.",
        },
      });
    }

    req.user = { id: decoded.id, role: user.role, clubId: user.clubId };
    next();
  } catch {
    return res.status(500).json({
      status: "error",
      error: {
        code: "SERVER_ERROR",
        message: "Server error",
      },
    });
  }
}
