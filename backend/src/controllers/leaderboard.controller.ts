import { Response } from "express";
import { z } from "zod";
import { AuthRequest } from "../types";
import { AppError, sendError } from "../utils/AppError";
import { getLeaderboard } from "../services/leaderboard.service";

const querySchema = z.object({
  period: z.enum(["week", "all"]).default("week"),
});

// GET /leaderboard?period=week|all  (the caller's own club only)
export const leaderboard = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user?.id || !req.user?.clubId) {
      throw new AppError("UNAUTHENTICATED", "You must be logged in.", 401);
    }

    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        'period must be "week" or "all"',
        400,
      );
    }

    const data = await getLeaderboard(
      req.user.clubId,
      req.user.id,
      parsed.data.period,
    );

    return res.status(200).json({ status: "success", data });
  } catch (err) {
    return sendError(res, err);
  }
};
