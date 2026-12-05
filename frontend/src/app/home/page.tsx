// src/app/home/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";

// GET /me is now real — the greeting below uses it.
// Everything else here still needs these endpoints before it can be real:
//   GET /chapters/current       -> task title, discussionQuestion, keyScripture, deadline
//   GET /chapters/:id/reading   -> status, percent, dailyReads[]
const MOCK = {
  weekLabel: "Week 4: Chapter 4",
  deadline: "Due Sunday, 9:00 PM",
  streak: 3,
  points: 46,
  rank: 4,
  discussionQuestion:
    "What does the author say stands between a believer and receiving from God, and where do you see it in your own life?",
  keyScripture: "Mark 11:24",
};

const DAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
const TODAY_INDEX = 3; // Thursday, for this mock — replace with a real date calc later

export default function HomePage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();

  const [percent, setPercent] = useState(42);
  const [daysRead, setDaysRead] = useState([1, 1, 0, 1, 0, 0, 0]);
  const [confirming, setConfirming] = useState(false);

  const daysCount = daysRead.reduce((a, b) => a + b, 0);
  const alreadyReadToday = daysRead[TODAY_INDEX] === 1;

  const circumference = 2 * Math.PI * 40; // r=40
  const dashOffset = circumference * (1 - percent / 100);

  const heroTitle =
    percent >= 100
      ? "Chapter finished!"
      : percent > 0
        ? "Keep going, you've started"
        : "Start reading today";

  function handleReadToday() {
    if (alreadyReadToday) return;
    // TODO: POST /chapters/:id/reading/daily
    setDaysRead((prev) => prev.map((d, i) => (i === TODAY_INDEX ? 1 : d)));
    setPercent((p) => Math.min(100, p + 10));
    setConfirming(true);
    setTimeout(() => setConfirming(false), 2000);
  }

  // Redirects are a side effect, so they belong in an effect, not in the
  // render body — calling router.replace() while rendering is what causes
  // React's "Cannot update a component while rendering" error.
  useEffect(() => {
    if (!userLoading && !user) router.replace("/login");
  }, [userLoading, user, router]);

  // While UserContext is still asking GET /me "who am I?", or once we know
  // there's no session and we're about to redirect, show a loading state
  // instead of a broken/empty home screen.
  if (userLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Good morning, {user.firstName}
        </p>
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white mt-0.5">
          {MOCK.weekLabel}
        </h1>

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
                stroke="#F2B53A"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                style={{ transition: "stroke-dashoffset 0.4s" }}
              />
            </svg>
            <span className="font-heading absolute inset-0 flex items-center justify-center text-xl font-extrabold">
              {percent}%
            </span>
          </div>
          <div>
            <p className="text-xs text-indigo-200">Your reading this week</p>
            <h2 className="font-heading text-lg font-bold mt-0.5">
              {heroTitle}
            </h2>
            <p className="text-xs text-indigo-200 mt-1">{MOCK.deadline}</p>
          </div>
        </div>

        {/* chips */}
        <div className="flex gap-2 flex-wrap mt-3">
          <Chip>🔥 {MOCK.streak}-week streak</Chip>
          <Chip>⭐ {MOCK.points} pts</Chip>
          <Chip>Rank #{MOCK.rank}</Chip>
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
            {DAY_LABELS.map((label, i) => (
              <div
                key={i}
                className="flex-1 text-center text-xs text-slate-400 dark:text-slate-500"
              >
                <div
                  className={`h-8 rounded-lg mb-1
                    ${daysRead[i] ? "bg-emerald-500" : "bg-slate-100 dark:bg-slate-800"}
                    ${i === TODAY_INDEX ? "ring-2 ring-amber-400 ring-offset-1 ring-offset-white dark:ring-offset-slate-900" : ""}`}
                />
                {label}
              </div>
            ))}
          </div>

          <button
            onClick={handleReadToday}
            disabled={alreadyReadToday}
            className="font-heading w-full mt-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold py-2.5 text-sm disabled:opacity-50"
          >
            {confirming
              ? "Logged! +1 pt"
              : alreadyReadToday
                ? "Already read today ✓"
                : "I read today"}
          </button>
        </div>

        {/* this week's question */}
        <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="font-heading font-bold text-indigo-950 dark:text-white mb-2">
            This week's question
          </h2>
          <p className="text-sm text-slate-700 dark:text-slate-200">
            {MOCK.discussionQuestion}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Key scripture: {MOCK.keyScripture}
          </p>

          <Link
            href="/review"
            className="font-heading block text-center w-full mt-4 rounded-xl bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold py-2.5 text-sm"
          >
            Review this chapter
          </Link>
        </div>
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
