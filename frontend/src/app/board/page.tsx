// src/app/board/page.tsx
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { ApiError } from "@/lib/apiClient";
import {
  fetchLeaderboard,
  Leaderboard,
  LeaderboardRow,
  Period,
} from "@/lib/leaderboard";
import { useLiveRefresh } from "@/lib/socket";

// Data: GET /leaderboard?period=week|all — every active member of your club,
// ranked by points (ties: whoever got there first, then alphabetical).
// Live: the server announces "leaderboard:changed" whenever anyone in the
// club gains or loses points; the open tab refetches, the other is dropped
// so it reloads fresh when opened.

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

export default function BoardPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [period, setPeriod] = useState<Period>("week");
  const [boards, setBoards] = useState<Partial<Record<Period, Leaderboard>>>(
    {},
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userLoading && !user) router.replace("/login");
  }, [userLoading, user, router]);

  // Fetch each tab the first time it's opened.
  const board = boards[period];
  useEffect(() => {
    if (!user || board) return;
    let cancelled = false;
    fetchLeaderboard(period)
      .then((data) => {
        if (cancelled) return;
        setError(null);
        setBoards((prev) => ({ ...prev, [period]: data }));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Could not reach the server. Check your connection.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [user, period, board]);

  useLiveRefresh(
    ["leaderboard:changed"],
    () => {
      fetchLeaderboard(period)
        .then((data) => {
          setError(null);
          setBoards({ [period]: data });
        })
        .catch(() => {}); // keep showing what we have
    },
    !!user,
  );

  if (userLoading || !user) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  const rows = board?.rows ?? [];
  const [first, second, third] = rows;
  const anyPoints = rows.some((r) => r.points > 0);
  // The podium shows as soon as anyone has points. Only people with points
  // stand on it; a place nobody has earned yet is an empty step. Everyone
  // else (including 0-point members) is in the list below.
  const onPodium = [first, second, third].filter(
    (r): r is LeaderboardRow => !!r && r.points > 0,
  );
  const showPodium = onPodium.length > 0;
  const listRows = rows.slice(onPodium.length);

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white">
          Leaderboard
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {period === "week"
            ? "Points earned this reading week"
            : "Points since you joined"}
        </p>

        {/* tabs */}
        <div className="flex gap-1 mt-4 p-1 rounded-xl bg-slate-200 dark:bg-slate-800">
          {(["week", "all"] as Period[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`flex-1 rounded-lg py-2 text-xs font-bold
                ${
                  period === p
                    ? "bg-white dark:bg-slate-900 text-indigo-950 dark:text-white shadow"
                    : "text-slate-500 dark:text-slate-400"
                }`}
            >
              {p === "week" ? "This week" : "All time"}
            </button>
          ))}
        </div>

        {error && !board && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {!board && !error && (
          <p className="mt-6 text-sm text-center text-slate-400">Loading…</p>
        )}

        {board && !anyPoints && (
          <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2.5">
            {period === "week"
              ? "No points yet this week. Tap “I read today” or submit your review to get on the board."
              : "No points yet. Submit a review to get on the board."}
          </p>
        )}

        {/* podium: only once the top three actually have points */}
        {showPodium && (
          <div className="grid grid-cols-3 items-end gap-3 mt-6">
            <PodiumBlock row={onPodium[1]} place={2} />
            <PodiumBlock row={onPodium[0]} place={1} />
            <PodiumBlock row={onPodium[2]} place={3} />
          </div>
        )}

        {/* full ranked list */}
        {board && listRows.length > 0 && (
          <ul className={`${showPodium ? "mt-3" : "mt-6"} space-y-2`}>
            {listRows.map((row) => (
              <li
                key={row.userId}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5
                  ${
                    row.isMe
                      ? "border-amber-400 bg-amber-50 dark:bg-amber-950/30"
                      : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                  }`}
              >
                <span className="w-8 h-8 rounded-full flex items-center justify-center flex-none font-heading font-extrabold text-sm bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                  {row.rank}
                </span>
                <span
                  className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-sm flex-none"
                  style={{ backgroundColor: colorFor(row.displayName) }}
                >
                  {row.displayName[0]}
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {row.displayName}
                  {row.isMe ? " (you)" : ""}
                </span>
                <span className="ml-auto font-heading font-extrabold text-base text-amber-700 dark:text-amber-300 flex-none">
                  {row.points}
                  <span className="text-[11px] font-bold ml-0.5">pts</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <AppNav />
    </div>
  );
}

// Podium block heights: first is tallest and sits in the middle.
const PODIUM_HEIGHT: Record<number, string> = {
  1: "h-32",
  2: "h-24",
  3: "h-20",
};

// One step of the podium: avatar, name and points above a separate block
// with the place number. First place is the tall accent block.
function PodiumBlock({
  row,
  place,
}: {
  row?: LeaderboardRow;
  place: number;
}) {
  const top = place === 1;
  // Nobody in this place yet: an empty, faded step keeps the podium shape.
  if (!row) {
    return (
      <div className="flex flex-col items-center text-center min-w-0">
        <div
          className={`w-full rounded-t-2xl flex items-start justify-center pt-3 font-heading font-extrabold text-2xl
            bg-slate-200/60 dark:bg-slate-800/50 text-slate-400 dark:text-slate-600 ${PODIUM_HEIGHT[place]}`}
        >
          {place}
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center text-center min-w-0">
      <span
        className="w-12 h-12 rounded-full flex items-center justify-center text-white font-bold text-base"
        style={{ backgroundColor: colorFor(row.displayName) }}
      >
        {row.displayName[0]}
      </span>
      <p className="mt-1.5 w-full text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
        {row.displayName.split(" ")[0]}
        {row.isMe ? " (you)" : ""}
      </p>
      <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
        {row.points} pts
      </p>
      <div
        className={`mt-2 w-full rounded-t-2xl flex items-start justify-center pt-3 font-heading font-extrabold
          ${PODIUM_HEIGHT[place]}
          ${
            top
              ? "bg-amber-400 text-white text-3xl glow-box-accent"
              : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-100 text-2xl"
          }
          ${row.isMe && !top ? "ring-2 ring-amber-400" : ""}`}
      >
        {place}
      </div>
    </div>
  );
}
