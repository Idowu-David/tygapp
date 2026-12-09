import { Types, isValidObjectId } from "mongoose";
import { Message, MAX_MESSAGE_CHARS } from "../models/Message";
import { Report, ReportReason } from "../models/Report";
import ReadingSchedule from "../models/ReadingSchedule";
import User from "../models/User";
import { AppError } from "../utils/AppError";
import { censor } from "../utils/profanity";

type Id = Types.ObjectId | string;

const LEADER_ROLES = ["leader", "admin"];
export const MESSAGE_INTERVAL_MS = 1000; // spec: 1 message per second
const PAGE_SIZE = 30;

// ---------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------

export interface ChatRoom {
  id: string;
  name: string;
  kind: "club" | "week";
}

// "general" is the whole club. Each published reading week also gets a room,
// "week-<scheduleId>", for talking about that week's chapter.
export async function listRooms(clubId: Id): Promise<ChatRoom[]> {
  const rooms: ChatRoom[] = [{ id: "general", name: "Club chat", kind: "club" }];

  const now = new Date();
  const current = await ReadingSchedule.findOne({
    clubId,
    status: "published",
    startDay: { $lte: now },
    deadline: { $gte: now },
  })
    .sort({ startDay: -1 })
    .select("title")
    .lean();

  if (current) {
    rooms.push({ id: `week-${current._id}`, name: current.title, kind: "week" });
  }
  return rooms;
}

// Checks a room id belongs to this club and returns it, or throws 404.
// Used by REST and by the socket "room:join" handler alike.
export async function resolveRoom(clubId: Id, roomId: string): Promise<string> {
  if (roomId === "general") return roomId;

  const match = /^week-([a-f0-9]{24})$/.exec(roomId);
  if (match) {
    const exists = await ReadingSchedule.exists({
      _id: match[1],
      clubId,
      status: { $ne: "draft" },
    });
    if (exists) return roomId;
  }
  throw new AppError("NOT_FOUND", "Chat room not found", 404);
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export interface MessageDTO {
  id: string;
  roomId: string;
  userId: string;
  displayName: string; // full name (the leaderboard still uses last initial)
  text: string | null; // null once deleted
  deleted: boolean;
  createdAt: string;
}

type Author = { _id: Types.ObjectId; firstName: string; lastName?: string };

// Chat shows full names so members know exactly who they are talking to.
function displayName(u: Author | null | undefined) {
  if (!u) return "Former member";
  return [u.firstName, u.lastName].map((n) => (n ?? "").trim()).filter(Boolean).join(" ");
}

function toDTO(m: {
  _id: Types.ObjectId;
  roomId: string;
  userId: Author | Types.ObjectId | null;
  text: string;
  deleted: boolean;
  createdAt: Date;
}): MessageDTO {
  const author =
    m.userId && "firstName" in (m.userId as Author)
      ? (m.userId as Author)
      : null;
  return {
    id: m._id.toString(),
    roomId: m.roomId,
    userId: author ? author._id.toString() : String(m.userId),
    displayName: displayName(author),
    text: m.deleted ? null : m.text,
    deleted: m.deleted,
    createdAt: m.createdAt.toISOString(),
  };
}

// Newest page first; pass `before` (a message id) to load older ones.
// Returned oldest-to-newest so the client can render top-down.
export async function listMessages(
  clubId: Id,
  roomId: string,
  before?: string,
) {
  const filter: Record<string, unknown> = { clubId, roomId };
  if (before && isValidObjectId(before)) filter._id = { $lt: before };

  const docs = await Message.find(filter)
    .sort({ _id: -1 })
    .limit(PAGE_SIZE + 1)
    .populate<{ userId: Author | null }>("userId", "firstName lastName")
    .lean();

  const hasMore = docs.length > PAGE_SIZE;
  const page = docs.slice(0, PAGE_SIZE).reverse();

  return {
    messages: page.map(toDTO),
    nextCursor: hasMore ? page[0]._id.toString() : null,
  };
}

export async function sendMessage(
  clubId: Id,
  userId: string,
  roomId: string,
  rawText: string,
): Promise<MessageDTO> {
  const text = rawText.trim();
  if (!text) {
    throw new AppError("VALIDATION_ERROR", "Message can't be empty.", 400);
  }
  if (text.length > MAX_MESSAGE_CHARS) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Messages can be at most ${MAX_MESSAGE_CHARS} characters.`,
      400,
    );
  }

  // Status is read fresh from the DB, not the JWT, so a mute takes effect
  // immediately rather than when the member's token expires.
  const user = await User.findOne({ _id: userId, clubId }).select(
    "firstName lastName status",
  );
  if (!user || user.status === "deactivated") {
    throw new AppError("FORBIDDEN", "Your account can't send messages.", 403);
  }
  if (user.status === "muted") {
    throw new AppError(
      "FORBIDDEN",
      "A leader has muted you, so you can't send messages right now.",
      403,
    );
  }

  const last = await Message.findOne({ userId })
    .sort({ createdAt: -1 })
    .select("createdAt")
    .lean();
  if (last && Date.now() - last.createdAt.getTime() < MESSAGE_INTERVAL_MS) {
    throw new AppError(
      "RATE_LIMITED",
      "You're sending messages too quickly. Wait a second.",
      429,
    );
  }

  const message = await Message.create({
    clubId,
    roomId,
    userId,
    text: censor(text),
  });

  return toDTO({
    ...message.toObject(),
    userId: { _id: user._id, firstName: user.firstName, lastName: user.lastName },
  });
}

// Authors can delete their own messages; leaders can delete any message in
// their club. It's a soft delete: everyone sees "message deleted".
export async function deleteMessage(
  clubId: Id,
  actor: { id: string; role: string },
  messageId: string,
) {
  if (!isValidObjectId(messageId)) {
    throw new AppError("NOT_FOUND", "Message not found", 404);
  }
  const message = await Message.findOne({ _id: messageId, clubId });
  if (!message) throw new AppError("NOT_FOUND", "Message not found", 404);

  const isLeader = LEADER_ROLES.includes(actor.role);
  if (!isLeader && message.userId.toString() !== actor.id) {
    throw new AppError(
      "FORBIDDEN",
      "You can only delete your own messages.",
      403,
    );
  }

  if (!message.deleted) {
    message.deleted = true;
    message.deletedBy = new Types.ObjectId(actor.id);
    await message.save();
  }

  // A leader deleting a reported message resolves its open reports.
  if (isLeader) {
    await Report.updateMany(
      { messageId: message._id, status: "open" },
      { $set: { status: "actioned", action: "deleted", handledBy: actor.id } },
    );
  }

  return { id: message._id.toString(), roomId: message.roomId };
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export async function reportMessage(
  clubId: Id,
  reporterId: string,
  messageId: string,
  reason: ReportReason,
  note?: string,
) {
  if (!isValidObjectId(messageId)) {
    throw new AppError("NOT_FOUND", "Message not found", 404);
  }
  const message = await Message.findOne({ _id: messageId, clubId });
  if (!message) throw new AppError("NOT_FOUND", "Message not found", 404);

  if (message.userId.toString() === reporterId) {
    throw new AppError(
      "VALIDATION_ERROR",
      "You can't report your own message.",
      400,
    );
  }

  try {
    await Report.create({
      clubId,
      messageId: message._id,
      reporterId,
      reason,
      note: note?.trim() || undefined,
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new AppError(
        "CONFLICT",
        "You've already reported this message.",
        409,
      );
    }
    throw err;
  }

  await Message.updateOne({ _id: message._id }, { $inc: { reportedCount: 1 } });
}

// Leaders: open reports, newest first, with the message and its author.
export async function listOpenReports(clubId: Id) {
  const reports = await Report.find({ clubId, status: "open" })
    .sort({ createdAt: -1 })
    .populate<{ reporterId: Author | null }>("reporterId", "firstName lastName")
    .populate<{
      messageId: {
        _id: Types.ObjectId;
        roomId: string;
        text: string;
        deleted: boolean;
        createdAt: Date;
        userId: Author | null;
      } | null;
    }>({
      path: "messageId",
      select: "roomId text deleted createdAt userId",
      populate: { path: "userId", select: "firstName lastName" },
    })
    .lean();

  return reports.map((r) => ({
    id: r._id.toString(),
    reason: r.reason,
    note: r.note ?? null,
    createdAt: r.createdAt.toISOString(),
    reporter: displayName(r.reporterId),
    message: r.messageId ? toDTO(r.messageId) : null,
  }));
}

export async function dismissReport(
  clubId: Id,
  leaderId: string,
  reportId: string,
) {
  if (!isValidObjectId(reportId)) {
    throw new AppError("NOT_FOUND", "Report not found", 404);
  }
  const report = await Report.findOneAndUpdate(
    { _id: reportId, clubId, status: "open" },
    { $set: { status: "dismissed", action: "none", handledBy: leaderId } },
    { returnDocument: "after" },
  );
  if (!report) throw new AppError("NOT_FOUND", "Open report not found", 404);
  return report;
}
