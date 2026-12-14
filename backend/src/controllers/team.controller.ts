import { Response } from "express";
import { z } from "zod";
import { AuthRequest } from "../types";
import { AppError, sendError } from "../utils/AppError";
import {
  getMyTeam,
  listTeams,
  setMemberTeam,
  updateTeam,
} from "../services/team.service";

const assignSchema = z
  .object({ teamId: z.string().min(1).nullable() })
  .strict();

const updateSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(30).optional(),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/, "Colour must look like #2E7DD7")
      .optional(),
  })
  .strict()
  .refine((v) => v.name !== undefined || v.color !== undefined, {
    message: "Send a name or a colour to change.",
  });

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

// GET /teams  (admin) -> { teams, unassigned }
export const getTeams = async (req: AuthRequest, res: Response) => {
  try {
    const data = await listTeams(actorOf(req).clubId);
    return res.status(200).json({ status: "success", data });
  } catch (err) {
    return sendError(res, err);
  }
};

// GET /teams/mine  (anyone) -> the caller's team, or null
export const getMine = async (req: AuthRequest, res: Response) => {
  try {
    const actor = actorOf(req);
    const data = await getMyTeam(actor.clubId, actor.id);
    return res.status(200).json({ status: "success", data });
  } catch (err) {
    return sendError(res, err);
  }
};

// PATCH /teams/:id  (admin) -> { name?, color? }
export const patchTeam = async (req: AuthRequest, res: Response) => {
  try {
    const actor = actorOf(req);
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) throw invalid(parsed.error);
    const data = await updateTeam(actor.clubId, req.params.id as string, parsed.data);
    return res.status(200).json({ status: "success", data });
  } catch (err) {
    return sendError(res, err);
  }
};

// PUT /teams/members/:userId  (admin) -> { teamId: string | null }
export const assignMember = async (req: AuthRequest, res: Response) => {
  try {
    const actor = actorOf(req);
    const parsed = assignSchema.safeParse(req.body);
    if (!parsed.success) throw invalid(parsed.error);
    const data = await setMemberTeam(
      actor.clubId,
      req.params.userId as string,
      parsed.data.teamId,
    );
    return res.status(200).json({ status: "success", data });
  } catch (err) {
    return sendError(res, err);
  }
};
