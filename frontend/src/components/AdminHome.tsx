// src/components/AdminHome.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppNav } from "@/components/AppNav";
import type { CurrentUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";
import { fetchLeaderboard, type LeaderboardRow } from "@/lib/leaderboard";
import { useLiveRefresh } from "@/lib/socket";

// Home for admins. Admins run the club rather than read in it (no reviews,
// no check-ins, not ranked), so instead of the reading card this shows how
// the club is doing and what needs doing.
//   GET /clubs/current              -> club name + join code
//   GET /reading-schedule/current   -> the week members see (or null)
//   GET /leaderboard?period=week    -> members + who's earned points this week
//   GET /submissions/pending        -> review queue count
//   GET /chat/reports               -> open reports, counted per message
// Each panel loads on its own so one failing call doesn't blank the page.

type Club = { name: string; joinCode: string };

type Schedule = {
  _id: string;
  title: string;
  deadline: string;
  chapterIds: { number: number }[];
};

type Report = { id: string; message: { id: string } | null };

type Loadable<T> = { state: "loading" } | { state: "ok"; value: T } | { state: "error" };

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function dueText(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString("en-NG", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

function chapterText(chapters: { number: number }[]) {
  const nums = chapters.map((c) => c.number).sort((a, b) => a - b);
  if (nums.length === 0) return "";
  if (nums.length === 1) return `Chapter ${nums[0]}`;
  return `Chapters ${nums[0]}–${nums[nums.length - 1]}`;
}

// notFound: what a 404 means for this endpoint. /reading-schedule/current
// answers 404 when no week is live; that is "nothing this week", not an error.
function useLoad<T>(
  path: string,
  map?: (raw: unknown) => T,
  notFound?: { value: T },
): Loadable<T> {
  const [value, setValue] = useState<Loadable<T>>({ state: "loading" });
  useEffect(() => {
    let cancelled = false;
    apiRequest<unknown>(path)
      .then((raw) => {
        if (!cancelled)
          setValue({ state: "ok", value: map ? map(raw) : (raw as T) });
      })
      .catch((err) => {
        if (cancelled) return;
        if (notFound && err instanceof ApiError && err.status === 404) {
          setValue({ state: "ok", value: notFound.value });
        } else {
          setValue({ state: "error" });
        }
      });
    return () => {
      cancelled = true;
    };
    // map is an inline function; path alone decides what's fetched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return value;
}

const card =
  "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4";
const sectionTitle =
  "font-heading text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-8";

export function AdminHome({ user }: { user: CurrentUser }) {
  const club = useLoad<Club>("/clubs/current");
  const week = useLoad<Schedule | null>("/reading-schedule/current", undefined, {
    value: null,
  });
  const pending = useLoad<number>("/submissions/pending", (raw) => (raw as unknown[]).length);
  const reported = useLoad<number>("/chat/reports", (raw) =>
    new Set((raw as Report[]).map((r) => r.message?.id ?? r.id)).size,
  );

  const [board, setBoard] = useState<Loadable<LeaderboardRow[]>>({ state: "loading" });
  const [copied, setCopied] = useState(false);

  const [boardTick, setBoardTick] = useState(0);
  useLiveRefresh(["leaderboard:changed"], () => setBoardTick((t) => t + 1));

  useEffect(() => {
    let cancelled = false;
    fetchLeaderboard("week")
      .then((b) => !cancelled && setBoard({ state: "ok", value: b.rows }))
      .catch(() => !cancelled && setBoard({ state: "error" }));
    return () => {
      cancelled = true;
    };
  }, [boardTick]);

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked; the code is on screen anyway.
    }
  }

  const rows = board.state === "ok" ? board.value : [];
  const active = rows.filter((r) => r.points > 0);
  const activePct = rows.length ? Math.round((active.length / rows.length) * 100) : 0;
  const attention =
    (pending.state === "ok" ? pending.value : 0) +
    (reported.state === "ok" ? reported.value : 0);

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {greeting()}, {user.firstName}
        </p>
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white mt-0.5">
          {club.state === "ok" ? club.value.name : "Your club"}
        </h1>
        <span className="inline-block mt-2 text-[11px] font-bold rounded-full px-2 py-0.5 bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
          Admin
        </span>

        {/* Invite */}
        {club.state === "ok" && (
          <div className={`${card} mt-5 flex items-center justify-between gap-3`}>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Invite members with join code
              </p>
              <p className="font-mono text-xl font-bold tracking-widest text-indigo-950 dark:text-white">
                {club.value.joinCode}
              </p>
            </div>
            <button
              onClick={() => copyCode(club.value.joinCode)}
              className="font-heading flex-none rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 px-3 text-sm"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}

        {/* Needs attention */}
        <h2 className={sectionTitle}>
          Needs attention
          {attention > 0 && (
            <span className="ml-1 normal-case text-red-600 dark:text-red-400">· {attention}</span>
          )}
        </h2>
        <div className="grid grid-cols-2 gap-3 mt-2">
          <CountTile href="/admin/review" icon="📝" label="To review" load={pending} noun="submission" />
          <CountTile href="/admin/moderation" icon="🚩" label="Chat reports" load={reported} noun="message" />
        </div>

        {/* This week */}
        <h2 className={sectionTitle}>This week</h2>
        <div className={`${card} mt-2`}>
          {week.state === "loading" && <p className="text-sm text-slate-400">Loading…</p>}
          {week.state === "error" && (
            <p className="text-sm text-red-700 dark:text-red-300">Couldn&apos;t load this week.</p>
          )}
          {week.state === "ok" && !week.value && (
            <>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Nothing is live, so members have nothing to read.
              </p>
              <Link
                href="/admin/weeks/new"
                className="font-heading block text-center w-full mt-3 rounded-xl bg-indigo-950 dark:bg-indigo-800 text-white font-bold py-2.5 text-sm"
              >
                + Set this week&apos;s reading
              </Link>
            </>
          )}
          {week.state === "ok" && week.value && (
            <>
              <p className="font-heading font-bold text-indigo-950 dark:text-white">
                {week.value.title}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {chapterText(week.value.chapterIds)} · due {dueText(week.value.deadline)}
              </p>

              {board.state === "ok" && rows.length > 0 && (
                <div className="mt-4">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {active.length} of {rows.length} members active
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">{activePct}%</span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${activePct}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Active = earned points this week (check-ins or a review).
                  </p>
                </div>
              )}
              {board.state === "ok" && rows.length === 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">
                  No members yet. Share the join code above.
                </p>
              )}
            </>
          )}
        </div>

        {/* Top this week */}
        {week.state === "ok" && week.value && active.length > 0 && (
          <>
            <h2 className={sectionTitle}>Leading this week</h2>
            <div className={`${card} mt-2`}>
              <ol className="space-y-2">
                {active.slice(0, 3).map((r) => (
                  <li key={r.userId} className="flex justify-between text-sm">
                    <span className="text-slate-800 dark:text-slate-100">
                      <span className="inline-block w-6 font-bold text-slate-400">{r.rank}</span>
                      {r.displayName}
                    </span>
                    <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                      {r.points} pts
                    </span>
                  </li>
                ))}
              </ol>
              <Link
                href="/board"
                className="block mt-3 text-xs font-semibold text-indigo-700 dark:text-indigo-300 underline"
              >
                Full leaderboard
              </Link>
            </div>
          </>
        )}

        {/* Shortcuts */}
        <div className="grid grid-cols-2 gap-3 mt-8">
          <Link href="/admin" className={`${card} block`}>
            <p className="text-xl">🛠️</p>
            <p className="font-heading font-bold text-indigo-950 dark:text-white mt-1">Leader tools</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Weeks, reviews, reports</p>
          </Link>
          <Link href="/admin/settings" className={`${card} block`}>
            <p className="text-xl">⚙️</p>
            <p className="font-heading font-bold text-indigo-950 dark:text-white mt-1">Club settings</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Books, chapters, code</p>
          </Link>
          <Link href="/admin/members" className={`${card} block`}>
            <p className="text-xl">👥</p>
            <p className="font-heading font-bold text-indigo-950 dark:text-white mt-1">Members</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Roles, muting, accounts</p>
          </Link>
          <Link href="/admin/teams" className={`${card} block`}>
            <p className="text-xl">🧩</p>
            <p className="font-heading font-bold text-indigo-950 dark:text-white mt-1">Team grouping</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Put members in teams</p>
          </Link>
        </div>
      </div>

      <AppNav />
    </div>
  );
}

function CountTile({
  href,
  icon,
  label,
  load,
  noun,
}: {
  href: string;
  icon: string;
  label: string;
  load: Loadable<number>;
  noun: string;
}) {
  const count = load.state === "ok" ? load.value : null;
  const hot = count !== null && count > 0;
  const sub =
    load.state === "loading"
      ? "Loading…"
      : load.state === "error"
        ? "Couldn't load"
        : count === 0
          ? "All clear"
          : `${count} ${noun}${count === 1 ? "" : "s"}`;

  return (
    <Link
      href={href}
      className={`rounded-2xl border p-4 block ${
        hot
          ? "bg-indigo-950 dark:bg-indigo-800 border-indigo-950 dark:border-indigo-700"
          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
      }`}
    >
      <p className="text-xl">{icon}</p>
      <p className={`font-heading font-bold mt-1 ${hot ? "text-white" : "text-indigo-950 dark:text-white"}`}>
        {label}
      </p>
      <p className={`text-xs mt-0.5 ${hot ? "text-indigo-200" : "text-slate-500 dark:text-slate-400"}`}>
        {sub}
      </p>
    </Link>
  );
}
