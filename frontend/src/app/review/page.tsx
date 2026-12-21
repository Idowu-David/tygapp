// src/app/review/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { EnablePushPrompt } from "@/components/PushSettings";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";

// Data sources:
//   GET  /reading-schedule/current               -> this week (title, chapters)
//   GET  /chapters/:scheduleId/reading           -> reading status (read-only here)
//   GET  /submissions/schedule/:scheduleId       -> your submission, if already sent
//   POST /submissions                            -> submit; the server scores it
// The points shown while typing are an estimate; the server's score is final.

const MIN_WORDS = 10;
const MIN_APPLY_WORDS = 5;
const MAX_CHARS = 500;
const EMPTY_TAKEAWAYS = ["", "", "", "", ""];

type Schedule = {
  _id: string;
  title: string;
  chapterIds: { number: number; title: string }[];
};

type ReadingLog = {
  status: "not_started" | "reading" | "finished";
  percent: number;
};

type Takeaway = {
  text: string;
  valid: boolean;
  flagged: boolean;
  flagReason?: string;
  starBonus: boolean;
  removed: boolean;
};

type Submission = {
  _id: string;
  takeaways: Takeaway[];
  applyText?: string;
  onTime: boolean;
  reviewStatus: "auto_approved" | "needs_review" | "approved" | "adjusted";
  pointsAwarded: number;
};

type BreakdownLine = { code: string; count: number; points: number };

const STATUS_LABEL: Record<ReadingLog["status"], string> = {
  not_started: "Not started",
  reading: "Reading",
  finished: "Finished",
};

const BREAKDOWN_LABEL: Record<string, string> = {
  TAKEAWAY: "Takeaways",
  APPLY: "Living it out",
  STREAK_BONUS: "Streak bonus",
};

function wordCount(s: string) {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

// Drafts are kept in this browser only, so a refresh or a dropped
// connection doesn't wipe what was typed. Storage can be unavailable
// (private mode, blocked site data), so every access is guarded.
const draftKey = (scheduleId: string) => `tyg:review-draft:${scheduleId}`;

function loadDraft(scheduleId: string) {
  try {
    const raw = localStorage.getItem(draftKey(scheduleId));
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (Array.isArray(d.takeaways) && d.takeaways.length === 5)
      return d as { takeaways: string[]; applyText: string };
  } catch {}
  return null;
}

function saveDraft(scheduleId: string, takeaways: string[], applyText: string) {
  try {
    localStorage.setItem(
      draftKey(scheduleId),
      JSON.stringify({ takeaways, applyText }),
    );
  } catch {}
}

function clearDraft(scheduleId: string) {
  try {
    localStorage.removeItem(draftKey(scheduleId));
  } catch {}
}

export default function ReviewPage() {
  const router = useRouter();
  const { user, loading: userLoading, refreshStats } = useUser();

  // undefined = loading, null = nothing published this week
  const [schedule, setSchedule] = useState<Schedule | null | undefined>(
    undefined,
  );
  const [log, setLog] = useState<ReadingLog | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [breakdown, setBreakdown] = useState<BreakdownLine[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [takeaways, setTakeaways] = useState(EMPTY_TAKEAWAYS);
  const [applyText, setApplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    // Admins do not submit reviews (the API refuses with 403).
    else if (user.role === "admin") router.replace("/admin");
  }, [userLoading, user, router]);

  useEffect(() => {
    if (!user || user.role === "admin") return;
    let cancelled = false;

    (async () => {
      let current: Schedule;
      try {
        current = await apiRequest<Schedule>("/reading-schedule/current");
      } catch (err) {
        if (cancelled) return;
        setSchedule(null);
        if (!(err instanceof ApiError && err.code === "NOT_FOUND")) {
          setLoadError(
            err instanceof ApiError
              ? err.message
              : "Could not reach the server. Check your connection.",
          );
        }
        return;
      }
      if (cancelled) return;
      setSchedule(current);

      // Restore any unsent draft for this week.
      const draft = loadDraft(current._id);
      if (draft) {
        setTakeaways(draft.takeaways);
        setApplyText(draft.applyText ?? "");
      }

      const [logResult, subResult] = await Promise.allSettled([
        apiRequest<ReadingLog>(`/chapters/${current._id}/reading`),
        apiRequest<Submission>(`/submissions/schedule/${current._id}`),
      ]);
      if (cancelled) return;

      if (logResult.status === "fulfilled") setLog(logResult.value);
      if (subResult.status === "fulfilled") {
        setSubmission(subResult.value);
      } else if (
        !(
          subResult.reason instanceof ApiError &&
          subResult.reason.code === "NOT_FOUND"
        )
      ) {
        setLoadError("Could not check whether you've already submitted.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  function updateTakeaway(i: number, value: string) {
    const next = takeaways.map((t, idx) => (idx === i ? value : t));
    setTakeaways(next);
    if (schedule) saveDraft(schedule._id, next, applyText);
  }

  function updateApply(value: string) {
    setApplyText(value);
    if (schedule) saveDraft(schedule._id, takeaways, value);
  }

  async function handleSubmit() {
    if (!schedule) return;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const result = await apiRequest<{
        submission: Submission;
        breakdown: BreakdownLine[];
        totalPoints: number;
      }>("/submissions", {
        method: "POST",
        body: JSON.stringify({
          scheduleId: schedule._id,
          takeaways: takeaways.map((t) => t.trim()),
          applyText: applyText.trim() || undefined,
        }),
      });

      clearDraft(schedule._id);
      setSubmission(result.submission);
      setBreakdown(result.breakdown);
      refreshStats(); // so Home and Profile show the new points
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      if (err instanceof ApiError && err.code === "CONFLICT") {
        setSubmitError("You've already submitted a review for this week.");
      } else if (err instanceof ApiError && err.code === "WEEK_CLOSED") {
        setSubmitError("This week has been closed, so reviews can't be sent.");
      } else {
        setSubmitError(
          err instanceof ApiError
            ? err.message
            : "Could not reach the server. Your draft is saved; try again.",
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (userLoading || !user || schedule === undefined) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  const chapterNums = (schedule?.chapterIds ?? [])
    .map((c) => c.number)
    .sort((a, b) => a - b);
  const heading = schedule
    ? `Review ${chapterNums.length === 1 ? `Chapter ${chapterNums[0]}` : schedule.title}`
    : "Review";

  return (
    <div
      className={`min-h-dvh bg-slate-50 dark:bg-slate-950 transition-colors ${
        schedule && !submission ? "pb-40" : "pb-24"
      }`}
    >
      <div className="max-w-sm mx-auto px-4 pt-10">
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white">
          {heading}
        </h1>

        {loadError && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {loadError}
          </p>
        )}

        {!schedule && !loadError && (
          <Card>
            <p className="text-sm text-slate-700 dark:text-slate-200">
              There&apos;s no chapter to review this week yet. Check back once
              your leader has published it.
            </p>
          </Card>
        )}

        {schedule && submission && (
          <SubmittedView submission={submission} breakdown={breakdown} />
        )}

        {schedule && !submission && (
          <ReviewForm
            log={log}
            takeaways={takeaways}
            applyText={applyText}
            onTakeaway={updateTakeaway}
            onApply={updateApply}
          />
        )}
      </div>

      {schedule && !submission && (
        <ScoreBar
          takeaways={takeaways}
          applyText={applyText}
          submitting={submitting}
          error={submitError}
          onSubmit={handleSubmit}
        />
      )}

      <AppNav />
    </div>
  );
}

function ReviewForm({
  log,
  takeaways,
  applyText,
  onTakeaway,
  onApply,
}: {
  log: ReadingLog | null;
  takeaways: string[];
  applyText: string;
  onTakeaway: (i: number, value: string) => void;
  onApply: (value: string) => void;
}) {
  const applyValid = wordCount(applyText) >= MIN_APPLY_WORDS;

  return (
    <>
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
        Share 5 things you learnt this week.
      </p>

      {/* reading status: read-only, days are marked on Home */}
      <Card>
        <div className="flex justify-between items-center">
          <h2 className="font-heading font-bold text-indigo-950 dark:text-white">
            Reading status
          </h2>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            {log ? STATUS_LABEL[log.status] : "–"}
          </span>
        </div>
        <div className="mt-3 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all"
            style={{ width: `${log?.percent ?? 0}%` }}
          />
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
          {log?.percent ?? 0}% of the week read.{" "}
          <Link href="/home" className="underline">
            Mark today on Home
          </Link>
        </p>
      </Card>

      {/* takeaways */}
      <Card>
        <h2 className="font-heading font-bold text-indigo-950 dark:text-white">
          5 things I learnt
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
          2 points each. Write at least {MIN_WORDS} words in your own words.
        </p>

        {takeaways.map((text, i) => {
          const count = wordCount(text);
          const valid = count >= MIN_WORDS;
          return (
            <div key={i} className="mb-3">
              <label className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                <span>Takeaway {i + 1}</span>
                <span
                  className={
                    valid ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
                  }
                >
                  {valid ? "2 pts ✓" : `${count} / ${MIN_WORDS} words`}
                </span>
              </label>
              <textarea
                value={text}
                onChange={(e) => onTakeaway(i, e.target.value)}
                maxLength={MAX_CHARS}
                placeholder="What did you learn?"
                rows={2}
                className={`w-full rounded-xl border-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100
                  px-3 py-2 text-sm focus:outline-none
                  ${valid ? "border-emerald-400" : "border-slate-200 dark:border-slate-700"}`}
              />
            </div>
          );
        })}

        <label className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-1 mt-4">
          <span>How I will live this out this week</span>
          <span
            className={
              applyValid ? "text-emerald-600 dark:text-emerald-400" : "text-slate-400"
            }
          >
            {applyValid ? "2 pts ✓" : `+2 pts at ${MIN_APPLY_WORDS} words`}
          </span>
        </label>
        <textarea
          value={applyText}
          onChange={(e) => onApply(e.target.value)}
          maxLength={MAX_CHARS}
          placeholder="One thing I will do differently"
          rows={2}
          className={`w-full rounded-xl border-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100
            px-3 py-2 text-sm focus:outline-none
            ${applyValid ? "border-emerald-400" : "border-slate-200 dark:border-slate-700"}`}
        />
      </Card>
    </>
  );
}

function ScoreBar({
  takeaways,
  applyText,
  submitting,
  error,
  onSubmit,
}: {
  takeaways: string[];
  applyText: string;
  submitting: boolean;
  error: string | null;
  onSubmit: () => void;
}) {
  const validCount = takeaways.filter((t) => wordCount(t) >= MIN_WORDS).length;
  const applyValid = wordCount(applyText) >= MIN_APPLY_WORDS;
  const estimate = validCount * 2 + (applyValid ? 2 : 0);

  return (
    <div className="fixed bottom-16 left-0 right-0 z-30 px-4">
      <div className="max-w-sm mx-auto">
        {error && (
          <p className="mb-2 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
        <div className="rounded-2xl bg-indigo-950 dark:bg-indigo-900 text-white px-4 py-3 flex justify-between items-center shadow-lg">
          <div>
            <p className="text-xs text-indigo-200">Estimated points</p>
            <p className="font-heading text-2xl font-extrabold text-amber-400">
              {estimate}
            </p>
          </div>
          <p className="text-xs text-indigo-200">{validCount} of 5 takeaways</p>
        </div>
        <button
          onClick={onSubmit}
          disabled={validCount < 5 || submitting}
          className="font-heading w-full mt-2 rounded-xl bg-amber-400 dark:bg-amber-500 text-white font-bold py-3 text-sm disabled:opacity-40"
        >
          {submitting ? "Submitting…" : "Submit review"}
        </button>
      </div>
    </div>
  );
}

function SubmittedView({
  submission,
  breakdown,
}: {
  submission: Submission;
  breakdown: BreakdownLine[] | null;
}) {
  const flagged = submission.takeaways.some((t) => t.flagged && !t.removed);

  return (
    <>
      <div className="mt-4 rounded-2xl bg-indigo-950 dark:bg-indigo-900 text-white p-5">
        <p className="text-xs text-indigo-200">Review submitted</p>
        <p className="font-heading text-3xl font-extrabold text-amber-400 mt-1">
          +{submission.pointsAwarded} pts
        </p>
        {breakdown && breakdown.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {breakdown.map((b) => (
              <li key={b.code} className="flex justify-between text-indigo-100">
                <span>
                  {BREAKDOWN_LABEL[b.code] ?? b.code}
                  {b.count > 1 ? ` × ${b.count}` : ""}
                </span>
                <span className="font-bold">+{b.points}</span>
              </li>
            ))}
          </ul>
        )}
        {!submission.onTime && (
          <p className="text-xs text-indigo-200 mt-3">
            Sent after the deadline, so it doesn&apos;t count toward your streak.
          </p>
        )}
        {flagged && (
          <p className="text-xs text-indigo-200 mt-3">
            A leader will take a quick look at one or more of your takeaways.
          </p>
        )}
      </div>

      <EnablePushPrompt />

      <Card>
        <h2 className="font-heading font-bold text-indigo-950 dark:text-white mb-3">
          Your takeaways
        </h2>
        <ol className="space-y-3">
          {submission.takeaways.map((t, i) => (
            <li key={i} className="text-sm">
              <p className="text-slate-700 dark:text-slate-200">{t.text}</p>
              <p className="text-xs mt-0.5">
                <TakeawayStatus t={t} />
              </p>
            </li>
          ))}
        </ol>
        {submission.applyText && (
          <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
              How I will live this out
            </p>
            <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">
              {submission.applyText}
            </p>
          </div>
        )}
      </Card>
    </>
  );
}

function TakeawayStatus({ t }: { t: Takeaway }) {
  if (t.removed)
    return (
      <span className="text-red-600 dark:text-red-400">
        Points removed by a leader
      </span>
    );
  if (!t.valid)
    return (
      <span className="text-slate-400">
        Didn&apos;t count (too short, or repeats another takeaway)
      </span>
    );
  return (
    <span className="text-emerald-600 dark:text-emerald-400">
      2 pts ✓{t.starBonus ? " · ⭐ star from a leader (+1)" : ""}
      {t.flagged ? " · being checked by a leader" : ""}
    </span>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
      {children}
    </div>
  );
}
