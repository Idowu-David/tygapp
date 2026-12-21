// src/app/home/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { AdminHome } from "@/components/AdminHome";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";
import { useMyRank } from "@/lib/leaderboard";

// Data sources:
//   GET  /auth/me                         -> greeting + streak/points (via useUser)
//   GET  /reading-schedule/current        -> week title, chapters, question, scripture, deadline
//   GET  /chapters/:scheduleId/reading    -> percent, dailyReads[]
//   POST /chapters/:scheduleId/reading/daily -> "I read today" (+1 pt, max 3/week)
//   GET  /leaderboard?period=all          -> your all-time rank (useMyRank)

type Chapter = {
  _id: string;
  number: number;
  title: string;
  keyScripture: string[];
};

type Schedule = {
  _id: string;
  title: string;
  discussionQuestion: string;
  startDay: string;
  deadline: string;
  chapterIds: Chapter[]; // populated by the backend
};

type ReadingLog = {
  status: "not_started" | "reading" | "finished";
  percent: number;
  dailyReads: boolean[];
};

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];

// Monday = 0 ... Sunday = 6, the same rotation the backend uses when it
// records "I read today".
function todayIndex() {
  return (new Date().getDay() + 6) % 7;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function chapterLabel(chapters: Chapter[]) {
  const nums = chapters.map((c) => c.number).sort((a, b) => a - b);
  if (nums.length === 0) return "";
  return nums.length === 1
    ? `Chapter ${nums[0]}`
    : `Chapters ${nums.join(", ")}`;
}

function formatDeadline(iso: string) {
  return new Date(iso).toLocaleString("en-NG", {
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
  });
}

function withDayRead(log: ReadingLog, day: number): ReadingLog {
  const dailyReads = log.dailyReads.map((d, i) => (i === day ? true : d));
  const percent = Math.round(
    (dailyReads.filter(Boolean).length / dailyReads.length) * 100,
  );
  return {
    dailyReads,
    percent,
    status: percent >= 100 ? "finished" : "reading",
  };
}

// Admins run the club rather than read in it (no check-ins, no reviews, not
// ranked), so they get a club overview instead of the reading card.
export default function HomePage() {
  const { user } = useUser();
  if (user?.role === "admin") return <AdminHome user={user} />;
  return <MemberHome />;
}

function MemberHome() {
  const router = useRouter();
  const { user, stats, loading: userLoading, refreshStats } = useUser();

  // undefined = still loading, null = no published schedule this week
  const [schedule, setSchedule] = useState<Schedule | null | undefined>(
    undefined,
  );
  const [log, setLog] = useState<ReadingLog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // null = no toast; otherwise the points the last tap earned (0 once the
  // weekly cap of 3 is reached)
  const [confirming, setConfirming] = useState<number | null>(null);

  // Refetches whenever total points change (e.g. after "I read today").
  const rank = useMyRank(!!user, stats?.totalPoints);

  // Redirects are a side effect, so they belong in an effect, not in the
  // render body — calling router.replace() while rendering is what causes
  // React's "Cannot update a component while rendering" error.
  useEffect(() => {
    if (!userLoading && !user) router.replace("/login");
  }, [userLoading, user, router]);

  // Load this week's schedule, then the user's reading log for it.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    (async () => {
      try {
        const current = await apiRequest<Schedule>("/reading-schedule/current");
        if (cancelled) return;
        setSchedule(current);

        const reading = await apiRequest<ReadingLog>(
          `/chapters/${current._id}/reading`,
        );
        if (!cancelled) setLog(reading);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === "NOT_FOUND") {
          setSchedule(null); // nothing published for this week yet
        } else {
          setSchedule(null);
          setLoadError(
            err instanceof ApiError
              ? err.message
              : "Could not reach the server. Check your connection.",
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  async function handleReadToday() {
    const today = todayIndex();
    if (!schedule || !log || log.dailyReads[today] || saving) return;

    // Optimistic: update straight away, roll back if the request fails.
    const previous = log;
    setLog(withDayRead(log, today));
    setActionError(null);
    setSaving(true);

    try {
      const updated = await apiRequest<ReadingLog & { pointsAwarded: number }>(
        `/chapters/${schedule._id}/reading/daily`,
        { method: "POST" },
      );
      setLog(updated);
      setConfirming(updated.pointsAwarded);
      setTimeout(() => setConfirming(null), 2000);
      if (updated.pointsAwarded) refreshStats();
    } catch (err) {
      setLog(previous);
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Could not save. Check your connection and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  // While UserContext is still asking GET /me "who am I?", or once we know
  // there's no session and we're about to redirect, show a loading state
  // instead of a broken/empty home screen.
  if (userLoading || !user) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  // Read the clock only after the early return above. With Cache Components
  // the first (logged-out, loading) render is prerendered at build time,
  // and reading the current time there fails the build.
  const today = todayIndex();
  const percent = log?.percent ?? 0;
  const dailyReads = log?.dailyReads ?? Array(7).fill(false);
  const daysCount = dailyReads.filter(Boolean).length;
  const alreadyReadToday = !!dailyReads[today];

  const circumference = 2 * Math.PI * 40; // r=40
  const dashOffset = circumference * (1 - percent / 100);

  const heroTitle =
    percent >= 100
      ? "Chapter finished!"
      : percent > 0
        ? "Keep going, you've started"
        : "Start reading today";

  const chapters = schedule?.chapterIds ?? [];
  const label = chapterLabel(chapters);
  const scriptures = chapters.flatMap((c) => c.keyScripture ?? []);

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {greeting()}, {user.firstName}
        </p>
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white mt-0.5">
          {schedule === undefined
            ? "Loading this week…"
            : schedule
              ? // Week titles usually already name the chapters (the
                // new-week form suggests "Week 1: Chapter 1"), so only
                // add the label when it isn't there.
                label &&
                !schedule.title.toLowerCase().includes(label.toLowerCase())
                ? `${schedule.title}: ${label}`
                : schedule.title
              : "No reading this week yet"}
        </h1>

        {/* chips */}
        <div className="flex gap-2 flex-wrap mt-3">
          <Chip>🔥 {stats?.weeklyStreak ?? 0}-week streak</Chip>
          <Chip>⭐ {stats?.totalPoints ?? 0} pts</Chip>
          {rank !== null && (
            <Link href="/board">
              <Chip>Rank #{rank}</Chip>
            </Link>
          )}
        </div>

        {loadError && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {loadError}
          </p>
        )}

        {schedule === null && !loadError && (
          <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-sm text-slate-700 dark:text-slate-200">
              Your leader hasn&apos;t published this week&apos;s chapter yet.
              Check back soon.
            </p>
          </div>
        )}

        {schedule && (
          <>
            {/* hero card: progress ring */}
            <div className="mt-4 rounded-2xl bg-indigo-950 dark:bg-indigo-900 text-white p-5 flex items-center gap-4">
              <div className="relative w-24 h-24 flex-none">
                <svg
                  width="96"
                  height="96"
                  viewBox="0 0 96 96"
                  className="-rotate-90"
                >
                  <circle
                    cx="48"
                    cy="48"
                    r="40"
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="10"
                  />
                  <circle
                    cx="48"
                    cy="48"
                    r="40"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    style={{ transition: "stroke-dashoffset 0.4s" }}
                  />
                </svg>
                <span className="font-heading absolute inset-0 flex items-center justify-center text-xl font-extrabold glow-text-primary">
                  {percent}%
                </span>
              </div>
              <div>
                <p className="text-xs text-indigo-200">Your reading this week</p>
                <h2 className="font-heading text-lg font-bold mt-0.5">
                  {heroTitle}
                </h2>
                <p className="text-xs text-indigo-200 mt-1">
                  Due {formatDeadline(schedule.deadline)}
                </p>
              </div>
            </div>

            {/* days read this week */}
            <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="flex justify-between items-center">
                <h2 className="font-heading font-bold text-indigo-950 dark:text-white">
                  Days read this week
                </h2>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                  {daysCount} of 7
                </span>
              </div>

              <div className="flex gap-1.5 mt-3">
                {DAY_LABELS.map((dayLabel, i) => (
                  <div
                    key={i}
                    className="flex-1 text-center text-xs text-slate-400 dark:text-slate-500"
                  >
                    <div
                      className={`h-8 rounded-lg mb-1
                        ${dailyReads[i] ? "bg-emerald-500" : "bg-slate-100 dark:bg-slate-800"}
                        ${i === today ? "ring-2 ring-amber-400 ring-offset-1 ring-offset-white dark:ring-offset-slate-900" : ""}`}
                    />
                    {dayLabel}
                  </div>
                ))}
              </div>

              <button
                onClick={handleReadToday}
                disabled={!log || alreadyReadToday || saving}
                className="font-heading w-full mt-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold py-2.5 text-sm disabled:opacity-50"
              >
                {confirming !== null
                  ? confirming > 0
                    ? `Logged! +${confirming} pt`
                    : "Logged! (max 3 pts a week reached)"
                  : alreadyReadToday
                    ? "Already read today ✓"
                    : "I read today"}
              </button>

              {actionError && (
                <p className="mt-2 text-xs text-red-700 dark:text-red-300">
                  {actionError}
                </p>
              )}
            </div>

            {/* this week's question */}
            <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <h2 className="font-heading font-bold text-indigo-950 dark:text-white mb-2">
                This week&apos;s question
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-200">
                {schedule.discussionQuestion}
              </p>
              {scriptures.length > 0 && (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
                  Key scripture: {scriptures.join("; ")}
                </p>
              )}

              <Link
                href="/review"
                className="font-heading block text-center w-full mt-4 rounded-xl bg-amber-400 dark:bg-amber-500 text-white font-bold py-2.5 text-sm"
              >
                Review this chapter
              </Link>
            </div>
          </>
        )}
      </div>

      <AppNav />
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
      {children}
    </span>
  );
}
