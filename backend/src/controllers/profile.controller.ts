import { Response } from "express";
import { getUserByID } from "../services/auth.service";
import { AuthRequest } from "../types";
import { getAllTeams, getUserStats } from "../services/profile.service";

// GET /auth/me
export const getMe = async (req: AuthRequest, res: Response) => {
  try {
    const id = req.user?.id as string;
    const clubId = req.user?.clubId;

    if (!id || !clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    const user = await getUserByID(id);

    if (!user) {
      return res.status(404).json({
        status: "error",
        error: { code: "USER_NOT_FOUND", message: "User not found" },
      });
    }

    // Was getUserStats(id) only — getUserStats now needs clubId too, since
    // it creates a UserStat document on first fetch if one doesn't exist yet.
    const userStat = await getUserStats(id, clubId);

    // `user` uses the exact same split shape that register and login return,
    // so the frontend's CurrentUser type fits all three. Sending the raw
    // Mongoose document here gave `_id` instead of `id`.
    return res.status(200).json({
      status: "success",
      data: {
        user: {
          id: user._id.toString(),
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          role: user.role,
        },
        stats: userStat,
      },
    });
  } catch (error) {
    console.error(`An internal server error occured: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// GET /profile/teams  (teams in the caller's own club only)
export const getTeams = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;

    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    const teams = await getAllTeams(clubId);

    return res.status(200).json({
      status: "success",
      message: "Teams fetched successfully",
      data: teams,
      count: teams.length,
    });
  } catch (error) {
    console.error(`An internal server error occured: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};
