// src/middlewares/authenticate.ts
import { Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { AuthRequest, IToken } from "../types";

// Runs before any protected route (GET /auth/me, and anything else that
// needs to know who's asking). Reads the JWT from the httpOnly cookie that
// register/login now set, verifies it, and attaches the decoded payload
// ({ id, role, clubId }) to req.user for the route handler to use.
//
// This is written as plain middleware (not using asyncHandler/AppError) to
// match the try/catch style the rest of auth.controller.ts already uses.
// If you later move auth.controller.ts over to the AppError + asyncHandler
// pattern, convert this at the same time so error handling stays consistent.
export function authenticate(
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

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET!) as IToken;
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({
      status: "error",
      error: {
        code: "UNAUTHENTICATED",
        message: "Your session has expired. Please log in again.",
      },
    });
  }
}
