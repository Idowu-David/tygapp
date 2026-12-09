import { Response, NextFunction } from "express";
import { AuthRequest } from "../types";

const allowedRoles = ["leader", "admin"];

// Must run AFTER authenticate (it relies on req.user being set).
// requireRole("leader") lets leaders and admins through;
// requireRole("admin") lets admins only.
export const requireRole = (role: "leader" | "admin") => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        status: "error",
        error: {
          code: "UNAUTHENTICATED",
          message: "You must be logged in.",
        },
      });
    }

    // 403, not 401: the user IS authenticated, they just lack permission.
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        status: "error",
        error: {
          code: "FORBIDDEN",
          message: "You do not have permission to do this.",
        },
      });
    }

    if (req.user.role === "leader" && role === "admin") {
      return res.status(403).json({
        status: "error",
        error: {
          code: "ADMIN_ACCESS_ONLY",
          message: "Admin access only",
        },
      });
    }

    next();
  };
};
