import type { Server as HttpServer } from "http";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { IToken } from "../types";
import User from "../models/User";
import { issuedBeforePasswordChange } from "../middlewares/authenticate";
import { resolveRoom } from "../services/chat.service";

// Socket.IO runs on the same HTTP server as Express — the reason this project
// uses a standalone Express API instead of Next.js API routes.
//
// Messages are SENT over REST (POST /api/chat/rooms/:roomId/messages), which
// is the one place they're validated, filtered and saved. Sockets only
// DELIVER: after a save, the controller calls broadcastMessage() and every
// client in that room receives it.

let io: Server | null = null;

const chatChannel = (clubId: string, roomId: string) =>
  `chat:${clubId}:${roomId}`;
// Every connection also joins its user's own channel (notifications, their
// points) and its club's channel (leaderboard and team changes).
const userChannel = (userId: string) => `user:${userId}`;
const clubChannel = (clubId: string) => `club:${clubId}`;

function readCookie(header: string | undefined, name: string) {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function initRealtime(httpServer: HttpServer) {
  io = new Server(httpServer, {
    cors: { origin: env.WEB_ORIGIN, credentials: true },
  });

  // Same check as the `authenticate` middleware: the httpOnly `token` cookie
  // rides along on the handshake. No valid token, no connection.
  // Like authenticate, status and club come from the database, not the token.
  io.use(async (socket, next) => {
    const token = readCookie(socket.handshake.headers.cookie, "token");
    if (!token) return next(new Error("UNAUTHENTICATED"));
    let decoded: IToken;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET) as IToken;
    } catch {
      return next(new Error("UNAUTHENTICATED"));
    }
    try {
      const user = await User.findById(decoded.id)
        .select("role status clubId passwordChangedAt")
        .lean();
      if (
        !user ||
        user.status === "deactivated" ||
        issuedBeforePasswordChange(decoded, user.passwordChangedAt)
      ) {
        return next(new Error("UNAUTHENTICATED"));
      }
      socket.data.user = { id: decoded.id, role: user.role, clubId: user.clubId };
      next();
    } catch {
      next(new Error("SERVER_ERROR"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as IToken;
    const clubId = String(user.clubId);
    socket.join(userChannel(String(user.id)));
    socket.join(clubChannel(clubId));

    // Join a chat room. resolveRoom only accepts rooms in the user's own
    // club, so a client can't listen in on another club by guessing ids.
    // A socket is in one chat room at a time (the tab on screen).
    socket.on("room:join", async (payload, ack) => {
      try {
        const roomId = await resolveRoom(clubId, String(payload?.roomId ?? ""));
        for (const r of socket.rooms) if (r.startsWith("chat:")) socket.leave(r);
        socket.join(chatChannel(clubId, roomId));
        if (typeof ack === "function") ack({ ok: true });
      } catch {
        if (typeof ack === "function") ack({ ok: false, error: "NOT_FOUND" });
      }
    });

    // Leaving the chat page: stop receiving chat messages, but keep the
    // connection for notifications and live leaderboard updates.
    socket.on("room:leave", () => {
      for (const r of socket.rooms) if (r.startsWith("chat:")) socket.leave(r);
    });
  });

  return io;
}

export function broadcastMessage(
  clubId: string,
  roomId: string,
  message: unknown,
) {
  io?.to(chatChannel(clubId, roomId)).emit("chat:message", message);
}

export function broadcastDeleted(clubId: string, roomId: string, id: string) {
  io?.to(chatChannel(clubId, roomId)).emit("chat:deleted", { id, roomId });
}

// Close every live connection a user has, e.g. right after they are
// deactivated, so they stop receiving chat immediately.
export async function disconnectUser(userId: string) {
  if (!io) return;
  const sockets = await io.fetchSockets();
  for (const s of sockets) {
    if ((s.data.user as IToken | undefined)?.id === userId) s.disconnect(true);
  }
}

// Live updates outside chat. Payloads are small: clients refetch what they
// show, so they never trust stale or partial data pushed at them.
export function emitToUsers(userIds: string[], event: string, payload?: unknown) {
  if (!io || userIds.length === 0) return;
  io.to(userIds.map(userChannel)).emit(event, payload ?? {});
}

export function emitToClub(clubId: string, event: string, payload?: unknown) {
  io?.to(clubChannel(clubId)).emit(event, payload ?? {});
}
