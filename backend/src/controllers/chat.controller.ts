import { Response } from "express";
import { z } from "zod";
import { AuthRequest } from "../types";
import { AppError, sendError } from "../utils/AppError";
import { MAX_MESSAGE_CHARS } from "../models/Message";
import { REPORT_REASONS } from "../models/Report";
import {
  deleteMessage,
  dismissReport,
  listMessages,
  listOpenReports,
  listRooms,
  reportMessage,
  resolveRoom,
  sendMessage,
} from "../services/chat.service";
import { broadcastDeleted, broadcastMessage } from "../realtime/socket";

const sendSchema = z
  .object({ text: z.string().min(1).max(MAX_MESSAGE_CHARS) })
  .strict();

const reportSchema = z
  .object({
    reason: z.enum(REPORT_REASONS),
    note: z.string().max(300).optional(),
  })
  .strict();

function requireUser(req: AuthRequest) {
  if (!req.user?.id || !req.user?.clubId) {
    throw new AppError("UNAUTHENTICATED", "You must be logged in.", 401);
  }
  return { ...req.user, clubId: String(req.user.clubId) };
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

// GET /chat/rooms
export const getRooms = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const rooms = await listRooms(user.clubId);
    return res.status(200).json({ status: "success", data: rooms });
  } catch (err) {
    return sendError(res, err);
  }
};

// GET /chat/rooms/:roomId/messages?before=<messageId>
export const getMessages = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const roomId = await resolveRoom(user.clubId, req.params.roomId as string);
    const before =
      typeof req.query.before === "string" ? req.query.before : undefined;

    const data = await listMessages(user.clubId, roomId, before);
    return res.status(200).json({ status: "success", data });
  } catch (err) {
    return sendError(res, err);
  }
};

// POST /chat/rooms/:roomId/messages  { text }
export const postMessage = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const roomId = await resolveRoom(user.clubId, req.params.roomId as string);
    const parsed = sendSchema.safeParse(req.body);
    if (!parsed.success) throw invalid(parsed.error);

    const message = await sendMessage(
      user.clubId,
      user.id,
      roomId,
      parsed.data.text,
    );

    // Deliver to everyone in the room (including the sender's other tabs).
    broadcastMessage(user.clubId, roomId, message);

    return res.status(201).json({ status: "success", data: message });
  } catch (err) {
    return sendError(res, err);
  }
};

// DELETE /chat/messages/:id  (author or leader)
export const removeMessage = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const result = await deleteMessage(
      user.clubId,
      { id: user.id, role: user.role },
      req.params.id as string,
    );

    broadcastDeleted(user.clubId, result.roomId, result.id);

    return res.status(200).json({ status: "success", data: result });
  } catch (err) {
    return sendError(res, err);
  }
};

// POST /chat/messages/:id/report  { reason, note? }
export const report = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) throw invalid(parsed.error);

    await reportMessage(
      user.clubId,
      user.id,
      req.params.id as string,
      parsed.data.reason,
      parsed.data.note,
    );

    return res.status(201).json({
      status: "success",
      message: "Thanks. A leader will take a look.",
      data: null,
    });
  } catch (err) {
    return sendError(res, err);
  }
};

// GET /chat/reports  (leaders)
export const getReports = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const reports = await listOpenReports(user.clubId);
    return res
      .status(200)
      .json({ status: "success", data: reports, count: reports.length });
  } catch (err) {
    return sendError(res, err);
  }
};

// PATCH /chat/reports/:id/dismiss  (leaders)
export const dismiss = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    await dismissReport(user.clubId, user.id, req.params.id as string);
    return res
      .status(200)
      .json({ status: "success", message: "Report dismissed", data: null });
  } catch (err) {
    return sendError(res, err);
  }
};
