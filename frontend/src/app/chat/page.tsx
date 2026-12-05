// src/app/chat/page.tsx
"use client";

import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";

// Entirely mock for now — there's no chat backend yet. Once it exists:
//   GET  /clubs/:id/messages?room=club|team   -> load history
//   POST /clubs/:id/messages                  -> send a message
//   socket event "message:new"                -> live updates from others
// No private DMs by design — chat stays in these group rooms only.

type Room = "club" | "team";

type Message = {
  id: string;
  name: string;
  text: string;
  time: string;
  me?: boolean;
};

const SEED: Record<Room, Message[]> = {
  club: [
    {
      id: "1",
      name: "Pastor Dami",
      text: "Welcome to week 4 everyone! 🎉",
      time: "9:02 AM",
    },
    {
      id: "2",
      name: "Ada",
      text: "Chapter 4 hit different, not gonna lie",
      time: "9:15 AM",
    },
    {
      id: "3",
      name: "Chinedu",
      text: "Same! The part about faith and patience 🔥",
      time: "9:16 AM",
    },
    {
      id: "4",
      name: "Tobi",
      text: "Still reading, will check in tonight",
      time: "9:40 AM",
      me: true,
    },
  ],
  team: [
    {
      id: "1",
      name: "Grace",
      text: "Team Gold let's go, we're #1 this week 🏆",
      time: "8:10 AM",
    },
    {
      id: "2",
      name: "Tobi",
      text: "On it! Reading now",
      time: "8:30 AM",
      me: true,
    },
  ],
};

const COLORS = [
  "#2E7DD7",
  "#E8604C",
  "#8B5CC8",
  "#2E9E6B",
  "#D98A1F",
  "#C4477E",
];
function colorFor(name: string) {
  return COLORS[name.charCodeAt(0) % COLORS.length];
}

export default function ChatPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [room, setRoom] = useState<Room>("club");
  const [messagesByRoom, setMessagesByRoom] =
    useState<Record<Room, Message[]>>(SEED);
  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const messages = messagesByRoom[room];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, room]);

  // Redirects are a side effect, so they belong in an effect, not in the
  // render body itself — calling router.replace() while rendering is what
  // triggered the "Cannot update a component while rendering" error.
  useEffect(() => {
    if (!userLoading && !user) router.replace("/login");
  }, [userLoading, user, router]);

  if (userLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  function handleSend() {
    const text = draft.trim();
    if (!text) return;

    // TODO: await apiRequest(`/clubs/${clubId}/messages`, { method: "POST", body: JSON.stringify({ room, text }) });
    const newMessage: Message = {
      id: crypto.randomUUID(),
      name: user!.firstName,
      text,
      time: new Date().toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      }),
      me: true,
    };
    setMessagesByRoom((prev) => ({
      ...prev,
      [room]: [...prev[room], newMessage],
    }));
    setDraft("");
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors pb-40 flex flex-col">
      <div className="max-w-sm w-full mx-auto px-4 pt-10 flex-1 flex flex-col min-h-0">
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white">
          Chat
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Group rooms only — no private messages.
        </p>

        {/* room tabs */}
        <div className="flex gap-1 mt-4 p-1 rounded-xl bg-slate-200 dark:bg-slate-800">
          {(["club", "team"] as Room[]).map((r) => (
            <button
              key={r}
              onClick={() => setRoom(r)}
              className={`flex-1 rounded-lg py-2 text-xs font-bold
                ${
                  room === r
                    ? "bg-white dark:bg-slate-900 text-indigo-950 dark:text-white shadow"
                    : "text-slate-500 dark:text-slate-400"
                }`}
            >
              {r === "club" ? "Club chat" : "My team"}
            </button>
          ))}
        </div>

        {/* messages */}
        <div className="flex-1 overflow-y-auto mt-4 space-y-3 pb-2">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-2 items-end ${m.me ? "flex-row-reverse" : ""}`}
            >
              {!m.me && (
                <span
                  className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold flex-none"
                  style={{ backgroundColor: colorFor(m.name) }}
                >
                  {m.name[0]}
                </span>
              )}
              <div
                className={`max-w-[75%] ${m.me ? "items-end" : "items-start"} flex flex-col`}
              >
                {!m.me && (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5 px-1">
                    {m.name}
                  </span>
                )}
                <div
                  className={`rounded-2xl px-3 py-2 text-sm
                    ${
                      m.me
                        ? "bg-amber-400 text-amber-950 rounded-br-sm"
                        : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm"
                    }`}
                >
                  {m.text}
                </div>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5 px-1">
                  {m.time}
                </span>
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* sticky input, above the bottom nav */}
      <div className="fixed bottom-16 left-0 right-0 z-30 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 px-4 py-2">
        <div className="max-w-sm mx-auto flex items-center gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder="Say something kind..."
            className="flex-1 rounded-full border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900
              text-slate-900 dark:text-slate-100 px-4 py-2.5 text-sm focus:border-amber-400 focus:outline-none"
          />
          <button
            onClick={handleSend}
            disabled={!draft.trim()}
            className="font-heading rounded-full bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold w-11 h-11 flex items-center justify-center text-lg disabled:opacity-40 flex-none"
          >
            ➤
          </button>
        </div>
      </div>

      <AppNav />
    </div>
  );
}
