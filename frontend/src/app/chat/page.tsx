// src/app/chat/page.tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";
import { getSocket } from "@/lib/socket";

// Data:
//   GET    /chat/rooms                          -> Club chat + this week's room
//   GET    /chat/rooms/:roomId/messages?before= -> history, 30 at a time
//   POST   /chat/rooms/:roomId/messages         -> send (filtered, 1 per second)
//   DELETE /chat/messages/:id                   -> your own, or any as a leader
//   POST   /chat/messages/:id/report            -> flag for a leader
//   socket "chat:message" / "chat:deleted"      -> live updates
// No private DMs by design — chat stays in group rooms only.

type Room = { id: string; name: string; kind: "club" | "week" };

type Message = {
  id: string;
  roomId: string;
  userId: string;
  displayName: string;
  text: string | null; // null once deleted
  deleted: boolean;
  createdAt: string;
};

type RoomState = { messages: Message[]; nextCursor: string | null };

const REPORT_REASONS = [
  { value: "inappropriate", label: "Inappropriate" },
  { value: "bullying", label: "Bullying" },
  { value: "spam", label: "Spam" },
  { value: "off_topic", label: "Off topic" },
  { value: "other", label: "Other" },
] as const;

const MAX_CHARS = 500;

const COLORS = [
  "#2E7DD7",
  "#E8604C",
  "#8B5CC8",
  "#2E9E6B",
  "#D98A1F",
  "#C4477E",
];
function colorFor(name: string) {
  return COLORS[(name.charCodeAt(0) || 0) % COLORS.length];
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

// Merge messages by id, keep them in order (ids are time-ordered).
function mergeMessages(existing: Message[], incoming: Message[]) {
  const byId = new Map(existing.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}

function errorText(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

export default function ChatPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const isLeader = user?.role === "leader" || user?.role === "admin";

  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [byRoom, setByRoom] = useState<Record<string, RoomState>>({});
  const [connected, setConnected] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<string | null>(null);
  const stickToBottom = useRef(true);

  useEffect(() => {
    if (!userLoading && !user) router.replace("/login");
  }, [userLoading, user, router]);

  // Rooms
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiRequest<Room[]>("/chat/rooms")
      .then((list) => {
        if (cancelled) return;
        setRooms(list);
        setRoomId((current) => current ?? list[0]?.id ?? null);
      })
      .catch((err) => {
        if (!cancelled)
          setLoadError(errorText(err, "Could not reach the server."));
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Join a room on the socket and (re)load its newest page. Runs on room
  // change and again after every reconnect, so nothing sent while the
  // connection was down is missed.
  const joinAndSync = useCallback((id: string) => {
    getSocket().emit("room:join", { roomId: id });
    apiRequest<RoomState>(`/chat/rooms/${encodeURIComponent(id)}/messages`)
      .then((page) => {
        setByRoom((prev) => {
          const existing = prev[id];
          return {
            ...prev,
            [id]: {
              messages: mergeMessages(existing?.messages ?? [], page.messages),
              nextCursor: existing ? existing.nextCursor : page.nextCursor,
            },
          };
        });
      })
      .catch((err) => setLoadError(errorText(err, "Could not load messages.")));
  }, []);

  // Chat events on the app-wide connection, while this page is open.
  useEffect(() => {
    if (!user) return;
    const socket = getSocket();

    const onConnect = () => {
      setConnected(true);
      if (roomRef.current) joinAndSync(roomRef.current);
    };
    const onDisconnect = () => setConnected(false);
    const onMessage = (m: Message) => {
      setByRoom((prev) => {
        const room = prev[m.roomId];
        if (!room) return prev; // not loaded yet; it'll arrive with history
        return {
          ...prev,
          [m.roomId]: { ...room, messages: mergeMessages(room.messages, [m]) },
        };
      });
    };
    const onDeleted = ({ id, roomId: rid }: { id: string; roomId: string }) => {
      setByRoom((prev) => {
        const room = prev[rid];
        if (!room) return prev;
        return {
          ...prev,
          [rid]: {
            ...room,
            messages: room.messages.map((m) =>
              m.id === id ? { ...m, deleted: true, text: null } : m,
            ),
          },
        };
      });
    };

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onDisconnect);
    socket.on("chat:message", onMessage);
    socket.on("chat:deleted", onDeleted);

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onDisconnect);
      socket.off("chat:message", onMessage);
      socket.off("chat:deleted", onDeleted);
      // Leave the chat room but keep the connection: other pages use it
      // for notifications and live leaderboard updates.
      socket.emit("room:leave");
    };
  }, [user, joinAndSync]);

  // Switching rooms
  useEffect(() => {
    roomRef.current = roomId;
    if (!roomId) return;
    stickToBottom.current = true;
    joinAndSync(roomId);
  }, [roomId, joinAndSync]);

  const current = roomId ? byRoom[roomId] : undefined;
  const messages = current?.messages ?? [];
  const lastId = messages[messages.length - 1]?.id;

  // Follow new messages at the bottom, but not when loading older ones.
  useEffect(() => {
    if (stickToBottom.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [lastId, roomId]);

  async function loadEarlier() {
    if (!roomId || !current?.nextCursor) return;
    stickToBottom.current = false;
    try {
      const page = await apiRequest<RoomState>(
        `/chat/rooms/${encodeURIComponent(roomId)}/messages?before=${current.nextCursor}`,
      );
      setByRoom((prev) => ({
        ...prev,
        [roomId]: {
          messages: mergeMessages(prev[roomId]?.messages ?? [], page.messages),
          nextCursor: page.nextCursor,
        },
      }));
    } catch (err) {
      setLoadError(errorText(err, "Could not load earlier messages."));
    }
  }

  async function handleSend() {
    const text = draft.trim();
    if (!text || !roomId || sending) return;
    setSending(true);
    setSendError(null);
    stickToBottom.current = true;

    try {
      const message = await apiRequest<Message>(
        `/chat/rooms/${encodeURIComponent(roomId)}/messages`,
        { method: "POST", body: JSON.stringify({ text }) },
      );
      // The socket delivers it too; mergeMessages drops the duplicate.
      setByRoom((prev) => {
        const room = prev[roomId] ?? { messages: [], nextCursor: null };
        return {
          ...prev,
          [roomId]: { ...room, messages: mergeMessages(room.messages, [message]) },
        };
      });
      setDraft("");
    } catch (err) {
      setSendError(errorText(err, "Couldn't send. Check your connection."));
    } finally {
      setSending(false);
    }
  }

  async function handleDelete(id: string) {
    setOpenMenu(null);
    try {
      await apiRequest(`/chat/messages/${id}`, { method: "DELETE" });
      // The socket's chat:deleted updates the list for everyone, us included.
    } catch (err) {
      setNotice(errorText(err, "Couldn't delete that message."));
    }
  }

  async function handleReport(id: string, reason: string) {
    setReporting(null);
    setOpenMenu(null);
    try {
      await apiRequest(`/chat/messages/${id}/report`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setNotice("Thanks for reporting. A leader will take a look.");
    } catch (err) {
      setNotice(errorText(err, "Couldn't send the report."));
    }
  }

  if (userLoading || !user) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 transition-colors pb-40 flex flex-col">
      <div className="max-w-sm w-full mx-auto px-4 pt-10 flex-1 flex flex-col min-h-0">
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white">
          Chat
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Group rooms only — no private messages. Tap a message to report it.
        </p>

        {/* room tabs */}
        {rooms && rooms.length > 0 && (
          <div className="flex gap-1 mt-4 p-1 rounded-xl bg-slate-200 dark:bg-slate-800">
            {rooms.map((r) => (
              <button
                key={r.id}
                onClick={() => setRoomId(r.id)}
                className={`flex-1 rounded-lg py-2 text-xs font-bold truncate px-2
                  ${
                    roomId === r.id
                      ? "bg-white dark:bg-slate-900 text-indigo-950 dark:text-white shadow"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
              >
                {r.kind === "week" ? `📖 ${r.name}` : r.name}
              </button>
            ))}
          </div>
        )}

        {!connected && (
          <p className="mt-3 text-xs text-amber-700 dark:text-amber-300">
            Reconnecting… new messages will appear once you&apos;re back online.
          </p>
        )}
        {loadError && (
          <p className="mt-3 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {loadError}
          </p>
        )}
        {notice && (
          <button
            onClick={() => setNotice(null)}
            className="mt-3 w-full text-left text-xs text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg px-3 py-2"
          >
            {notice} <span className="text-slate-400">(tap to close)</span>
          </button>
        )}

        {/* messages */}
        <div className="flex-1 overflow-y-auto mt-4 space-y-3 pb-2">
          {current?.nextCursor && (
            <button
              onClick={loadEarlier}
              className="w-full text-xs font-semibold text-indigo-700 dark:text-indigo-300 underline py-1"
            >
              Load earlier messages
            </button>
          )}

          {current && messages.length === 0 && (
            <p className="text-sm text-center text-slate-400 py-8">
              No messages yet. Say hello!
            </p>
          )}
          {!current && roomId && (
            <p className="text-sm text-center text-slate-400 py-8">Loading…</p>
          )}

          {messages.map((m) => {
            const mine = m.userId === user.id;
            const canDelete = !m.deleted && (mine || isLeader);
            const canReport = !m.deleted && !mine;
            const menuOpen = openMenu === m.id;

            return (
              <div
                key={m.id}
                className={`flex gap-2 items-end ${mine ? "flex-row-reverse" : ""}`}
              >
                {!mine && (
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold flex-none"
                    style={{ backgroundColor: colorFor(m.displayName) }}
                  >
                    {m.displayName[0]}
                  </span>
                )}
                <div
                  className={`max-w-[75%] ${mine ? "items-end" : "items-start"} flex flex-col`}
                >
                  {!mine && (
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5 px-1">
                      {m.displayName}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!canDelete && !canReport}
                    onClick={() => {
                      setReporting(null);
                      setOpenMenu(menuOpen ? null : m.id);
                    }}
                    className={`text-left rounded-2xl px-3 py-2 text-sm break-words
                      ${
                        m.deleted
                          ? "italic text-slate-400 bg-slate-100 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700"
                          : mine
                            ? "bg-amber-400 text-amber-950 rounded-br-sm"
                            : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm"
                      }`}
                  >
                    {m.deleted ? "Message deleted" : m.text}
                  </button>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 px-1">
                    {formatTime(m.createdAt)}
                  </span>

                  {/* actions */}
                  {menuOpen && reporting !== m.id && (
                    <div className="flex gap-2 mt-1">
                      {canReport && (
                        <button
                          onClick={() => setReporting(m.id)}
                          className="text-xs font-bold px-3 py-1.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                        >
                          🚩 Report
                        </button>
                      )}
                      {canDelete && (
                        <button
                          onClick={() => handleDelete(m.id)}
                          className="text-xs font-bold px-3 py-1.5 rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  )}
                  {reporting === m.id && (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <span className="w-full text-[11px] text-slate-500 dark:text-slate-400">
                        What&apos;s wrong with this message?
                      </span>
                      {REPORT_REASONS.map((r) => (
                        <button
                          key={r.value}
                          onClick={() => handleReport(m.id, r.value)}
                          className="text-xs font-semibold px-2.5 py-1.5 rounded-full border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                        >
                          {r.label}
                        </button>
                      ))}
                      <button
                        onClick={() => setReporting(null)}
                        className="text-xs px-2.5 py-1.5 text-slate-400 underline"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* sticky input, above the bottom nav */}
      <div className="fixed bottom-16 left-0 right-0 z-30 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 px-4 py-2">
        <div className="max-w-sm mx-auto">
          {sendError && (
            <p className="mb-1.5 text-xs text-red-700 dark:text-red-300">
              {sendError}
            </p>
          )}
          <div className="flex items-center gap-2">
            <input
              value={draft}
              maxLength={MAX_CHARS}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              placeholder="Say something kind..."
              disabled={!roomId}
              className="flex-1 rounded-full border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900
                text-slate-900 dark:text-slate-100 px-4 py-2.5 text-sm focus:border-amber-400 focus:outline-none"
            />
            <button
              onClick={handleSend}
              disabled={!draft.trim() || sending || !roomId}
              aria-label="Send message"
              className="font-heading rounded-full bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold w-11 h-11 flex items-center justify-center text-lg disabled:opacity-40 flex-none"
            >
              ➤
            </button>
          </div>
        </div>
      </div>

      <AppNav />
    </div>
  );
}
