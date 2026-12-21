// src/components/NotificationBell.tsx
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/apiClient";
import { getSocket, useLiveRefresh } from "@/lib/socket";
import { Bell } from "lucide-react";
import {
  playChime,
  primeChime,
  registerServiceWorker,
  setAppBadge,
  syncPush,
} from "@/lib/push";

// The bell in the top corner of every signed-in page.
//   GET  /notifications       -> { unread, items } (newest 30)
//   POST /notifications/read  -> mark all read (when the panel opens)
// New notifications arrive instantly over the socket ("notification:new").
// After a reconnect, on tab focus, and every few minutes as a safety net,
// the whole list is reloaded so nothing missed while offline is lost.
// A new one also plays a short chime (if sound is on) and shakes the bell,
// and the unread count is mirrored on the installed app's icon. The bell is
// on every signed-in page, so it also sets up phone notifications.

type Item = {
  id: string;
  type: string;
  message: string;
  link: string | null;
  read: boolean;
  createdAt: string;
};

type Feed = { unread: number; items: Item[] };

const POLL_MS = 5 * 60_000;

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function NotificationBell() {
  const router = useRouter();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [open, setOpen] = useState(false);
  const [ringing, setRinging] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  // Phone notifications: service worker, keep this device's subscription
  // fresh, unlock the chime on the first tap, and open the page a tapped
  // phone notification points to.
  useEffect(() => {
    registerServiceWorker()?.then(() => syncPush());
    primeChime();
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "tyg:navigate" && typeof e.data.link === "string") {
        router.push(e.data.link);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);

  const load = useCallback(() => {
    apiRequest<Feed>("/notifications")
      .then(setFeed)
      // Keep whatever we had; the next poll will try again.
      .catch(() => {});
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, POLL_MS);
    window.addEventListener("focus", load);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [load]);

  // Instant delivery. If the panel is open the person is looking at it, so
  // the new item counts as read straight away.
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  useEffect(() => {
    const socket = getSocket();
    const onNew = (item: Item) => {
      const seen = openRef.current;
      setFeed((prev) => {
        const items = prev?.items ?? [];
        if (items.some((i) => i.id === item.id)) return prev;
        return {
          unread: (prev?.unread ?? 0) + (seen ? 0 : 1),
          items: [item, ...items].slice(0, 30),
        };
      });
      if (seen) apiRequest("/notifications/read", { method: "POST" }).catch(() => {});
      playChime();
      setRinging(true);
    };
    socket.on("notification:new", onNew);
    return () => {
      socket.off("notification:new", onNew);
    };
  }, []);
  // Reconnected after being offline: reload in case something was missed.
  useLiveRefresh([], load);

  // Close when tapping outside the panel.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next && feed && feed.unread > 0) {
      // Show them as unread this time (highlighted), but clear the badge.
      setFeed({ ...feed, unread: 0 });
      apiRequest("/notifications/read", { method: "POST" }).catch(() => {});
    }
    if (!next) load();
  }

  function go(item: Item) {
    setOpen(false);
    if (item.link) router.push(item.link);
  }

  const unread = feed?.unread ?? 0;

  // Mirror the count on the app icon (installed app only).
  useEffect(() => {
    if (feed) setAppBadge(unread);
  }, [feed, unread]);

  // Stop the shake once it has played.
  useEffect(() => {
    if (!ringing) return;
    const t = setTimeout(() => setRinging(false), 900);
    return () => clearTimeout(t);
  }, [ringing]);

  return (
    <div ref={panelRef} className="fixed top-4 right-16 z-50">
      <button
        onClick={toggle}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative w-9 h-9 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex items-center justify-center text-slate-700 dark:text-slate-200"
      >
        <Bell
          size={18}
          strokeWidth={2.25}
          className={ringing ? "bell-ring" : ""}
          aria-hidden
        />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-5rem)] max-h-[70vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg">
          <p className="font-heading font-bold text-indigo-950 dark:text-white px-4 pt-3 pb-2">
            Notifications
          </p>
          {!feed && <p className="px-4 pb-4 text-sm text-slate-400">Loading…</p>}
          {feed && feed.items.length === 0 && (
            <p className="px-4 pb-4 text-sm text-slate-500 dark:text-slate-400">
              Nothing yet. Updates about your team and the leaderboard show up here.
            </p>
          )}
          {feed && feed.items.length > 0 && (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {feed.items.map((n) => (
                <li key={n.id}>
                  <button
                    onClick={() => go(n)}
                    className={`w-full text-left px-4 py-3 ${
                      n.read ? "" : "bg-amber-50 dark:bg-amber-950/30"
                    }`}
                  >
                    <span className="block text-sm text-slate-800 dark:text-slate-100">
                      {n.message}
                    </span>
                    <span className="block text-[11px] text-slate-400 mt-0.5">
                      {ago(n.createdAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
