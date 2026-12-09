import { Response } from "express";
import { z } from "zod";
import { AuthRequest } from "../types";
import { AppError, sendError } from "../utils/AppError";
import {
  listMembers,
  setMemberRole,
  setMemberStatus,
} from "../services/member.service";
import { disconnectUser } from "../realtime/socket";

const statusSchema = z
  .object({ status: z.enum(["active", "muted", "deactivated"]) })
  .strict();
const roleSchema = z.object({ role: z.enum(["user", "leader"]) }).strict();

function actorOf(req: AuthRequest) {
  if (!req.user?.id || !req.user?.clubId) {
    throw new AppError("UNAUTHENTICATED", "You must be logged in.", 401);
  }
  return req.user;
}

function invalid(error: z.ZodError) {
  const first = error.issues[0];
  const where = first?.path.length ? `${first.path.join(".")}: ` : "";
  return new AppError(
    "VALIDATION_ERROR",
    `${where}${first?.message ?? "Invalid request"}`,
    400,
  );
}

const summary = (m: { _id: unknown; role: string; status: string }) => ({
  id: String(m._id),
  role: m.role,
  status: m.status,
});

// GET /members  (leader)
export const getMembers = async (req: AuthRequest, res: Response) => {
  try {
    const members = await listMembers(actorOf(req));
    return res
      .status(200)
      .json({ status: "success", data: members, count: members.length });
  } catch (err) {
    return sendError(res, err);
  }
};

// PATCH /members/:id/status  (leader: mute/unmute members; admin: all)
export const updateStatus = async (req: AuthRequest, res: Response) => {
  try {
    const actor = actorOf(req);
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) throw invalid(parsed.error);

    const { member, changed } = await setMemberStatus(
      actor,
      req.params.id as string,
      parsed.data.status,
    );

    // A deactivated user's open chat connection would otherwise keep
    // receiving messages until they closed the tab.
    if (changed && member.status === "deactivated") {
      await disconnectUser(String(member._id));
    }

    return res.status(200).json({ status: "success", data: summary(member) });
  } catch (err) {
    return sendError(res, err);
  }
};

// PATCH /members/:id/role  (admin)
export const updateRole = async (req: AuthRequest, res: Response) => {
  try {
    const actor = actorOf(req);
    const parsed = roleSchema.safeParse(req.body);
    if (!parsed.success) throw invalid(parsed.error);

    const { member } = await setMemberRole(
      actor,
      req.params.id as string,
      parsed.data.role,
    );
    return res.status(200).json({ status: "success", data: summary(member) });
  } catch (err) {
    return sendError(res, err);
  }
};
