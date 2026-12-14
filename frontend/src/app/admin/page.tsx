// src/app/admin/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";

// Leader home: what needs attention, plus the club's reading weeks.
//   GET   /submissions/pending              -> count for the review queue
//   GET   /chat/reports                     -> count for chat reports
//   GET   /reading-schedule                 -> every week, newest first
//   PATCH /reading-schedule/:id/publish     -> draft -> published
//   PATCH /reading-schedule/:id/close       -> published -> closed
// Each panel loads on its own, so one failing call doesn't blank the page.

type Schedule = {
  _id: string;
  title: string;
  weekKey: string;
  status: "draft" | "published" | "closed";
  startDay: string;
  deadline: string;
  chapterIds: unknown[];
};

type Report = { id: string; message: { id: string } | null };

const STATUS_STYLE: Record<Schedule["status"], string> = {
  draft:
    "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  published:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  closed: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};

const STATUS_LABEL: Record<Schedule["status"], string> = {
  draft: "Draft",
  published: "Live",
  closed: "Closed",
};

function day(iso: string) {
  return new Date(iso).toLocaleDateString("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function errorText(err: unknown) {
  return err instanceof ApiError
    ? err.message
    : "Could not reach the server. Check your connection.";
}

export default function AdminPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const isLeader = user?.role === "leader" || user?.role === "admin";

  const [pending, setPending] = useState<number | null>(null);
  const [reported, setReported] = useState<number | null>(null);
  const [schedules, setSchedules] = useState<Schedule[] | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState(0);

  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    else if (!isLeader) router.replace("/home");
  }, [userLoading, user, isLeader, router]);

  useEffect(() => {
    if (!isLeader) return;
    let cancelled = false;

    apiRequest<unknown[]>("/submissions/pending")
      .then((list) => !cancelled && setPending(list.length))
      .catch(() => !cancelled && setPending(-1));

    // Count reported messages, not individual reports, to match the
    // grouped cards on the reports page.
    apiRequest<Report[]>("/chat/reports")
      .then((list) => {
        if (cancelled) return;
        const ids = new Set(list.map((r) => r.message?.id ?? r.id));
        setReported(ids.size);
      })
      .catch(() => !cancelled && setReported(-1));

    apiRequest<Schedule[]>("/reading-schedule")
      .then((list) => {
        if (cancelled) return;
        setSchedules(list);
        setLoadedAt(Date.now());
      })
      .catch((err) => !cancelled && setScheduleError(errorText(err)));

    return () => {
      cancelled = true;
    };
  }, [isLeader]);

  function replaceSchedule(updated: Schedule) {
    setSchedules((prev) =>
      (prev ?? []).map((s) => (s._id === updated._id ? updated : s)),
    );
  }

  if (userLoading || !user || !isLeader) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  // Mirrors GET /reading-schedule/current: published AND inside its dates.
  const now = loadedAt;
  const published = schedules?.find((s) => s.status === "published") ?? null;
  const live =
    published &&
    new Date(published.startDay).getTime() <= now &&
    new Date(published.deadline).getTime() >= now
      ? published
      : null;
  const drafts = schedules?.filter((s) => s.status === "draft") ?? [];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <Link
          href="/profile"
          className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 underline"
        >
          ← Back
        </Link>
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white mt-2">
          Leader tools
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {user.role === "admin" ? "Admin" : "Leader"} · {user.firstName}
        </p>

        {/* Needs attention */}
        <div className="grid grid-cols-2 gap-3 mt-5">
          <AttentionTile
            href="/admin/review"
            icon="📝"
            label="To review"
            count={pending}
            noun="submission"
          />
          <AttentionTile
            href="/admin/moderation"
            icon="🚩"
            label="Chat reports"
            count={reported}
            noun="message"
          />
        </div>

        <Link
          href="/admin/members"
          className="mt-3 flex items-center justify-between rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4"
        >
          <span>
            <span className="font-heading block font-bold text-indigo-950 dark:text-white">
              👥 Members
            </span>
            <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {user.role === "admin"
                ? "Mute, make leaders, deactivate"
                : "See the club, mute in chat"}
            </span>
          </span>
          <span className="text-slate-400">›</span>
        </Link>

        {/* This week */}
        <h2 className="font-heading text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-8">
          This week
        </h2>
        <div className="mt-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          {!schedules && !scheduleError && (
            <p className="text-sm text-slate-400">Loading…</p>
          )}
          {scheduleError && (
            <p className="text-sm text-red-700 dark:text-red-300">
              {scheduleError}
            </p>
          )}
          {schedules && !live && (
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {published
                ? `"${published.title}" is published but outside its dates (${day(published.startDay)} – ${day(published.deadline)}), so members don't see it.`
                : "No week is live. Members see nothing to read until you publish one."}
            </p>
          )}
          {live && (
            <>
              <p className="font-heading font-bold text-indigo-950 dark:text-white">
                {live.title}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {live.weekKey} · {live.chapterIds.length} chapter
                {live.chapterIds.length === 1 ? "" : "s"} · due{" "}
                {day(live.deadline)}
              </p>
            </>
          )}
        </div>

        <Link
          href="/admin/weeks/new"
          className="font-heading block text-center w-full mt-3 rounded-xl bg-indigo-950 dark:bg-indigo-800 text-white font-bold py-3 text-sm"
        >
          + New reading week
        </Link>

        {/* All weeks */}
        {schedules && schedules.length > 0 && (
          <>
            <h2 className="font-heading text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-8">
              Reading weeks
              {drafts.length > 0 && (
                <span className="normal-case font-semibold text-amber-700 dark:text-amber-300">
                  {" "}
                  · {drafts.length} draft{drafts.length === 1 ? "" : "s"}
                </span>
              )}
            </h2>
            <div className="space-y-3 mt-2">
              {schedules.map((s) => (
                <ScheduleRow
                  key={s._id}
                  schedule={s}
                  canPublish={!published}
                  onUpdated={replaceSchedule}
                />
              ))}
            </div>
          </>
        )}

        {user.role === "admin" && (
          <>
            <h2 className="font-heading text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-8">
              Admin
            </h2>
            <Link
              href="/admin/settings"
              className="mt-2 block rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4"
            >
              <p className="font-heading font-bold text-indigo-950 dark:text-white">
                ⚙️ Club settings
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Name, join code, books and chapters
              </p>
            </Link>
            <Link
              href="/admin/teams"
              className="mt-3 block rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4"
            >
              <p className="font-heading font-bold text-indigo-950 dark:text-white">
                🧩 Team grouping
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Put members in teams, rename teams
              </p>
            </Link>
          </>
        )}
      </div>

      <AppNav />
    </div>
  );
}

function AttentionTile({
  href,
  icon,
  label,
  count,
  noun,
}: {
  href: string;
  icon: string;
  label: string;
  count: number | null; // null = loading, -1 = failed
  noun: string;
}) {
  const hot = count !== null && count > 0;
  const sub =
    count === null
      ? "Loading…"
      : count < 0
        ? "Couldn't load"
        : count === 0
          ? "All clear"
          : `${count} ${noun}${count === 1 ? "" : "s"}`;

  return (
    <Link
      href={href}
      className={`rounded-2xl border p-4 block ${
        hot
          ? "bg-indigo-950 dark:bg-indigo-800 border-indigo-950 dark:border-indigo-700 text-white"
          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
      }`}
    >
      <p className="text-xl">{icon}</p>
      <p
        className={`font-heading font-bold mt-1 ${
          hot ? "text-white" : "text-indigo-950 dark:text-white"
        }`}
      >
        {label}
      </p>
      <p
        className={`text-xs mt-0.5 ${
          hot ? "text-indigo-200" : "text-slate-500 dark:text-slate-400"
        }`}
      >
        {sub}
      </p>
    </Link>
  );
}

function ScheduleRow({
  schedule,
  canPublish,
  onUpdated,
}: {
  schedule: Schedule;
  canPublish: boolean;
  onUpdated: (s: Schedule) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(action: "publish" | "close") {
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<Schedule>(
        `/reading-schedule/${schedule._id}/${action}`,
        { method: "PATCH" },
      );
      onUpdated(updated);
      setConfirm(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const { status } = schedule;
  const action =
    status === "draft" ? "publish" : status === "published" ? "close" : null;

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
      <div className="flex justify-between items-start gap-2">
        <div className="min-w-0">
          <p className="font-heading font-bold text-indigo-950 dark:text-white truncate">
            {schedule.title}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {schedule.weekKey} · {day(schedule.startDay)} –{" "}
            {day(schedule.deadline)}
          </p>
        </div>
        <span
          className={`flex-none text-[11px] font-bold rounded-full px-2 py-0.5 ${STATUS_STYLE[status]}`}
        >
          {STATUS_LABEL[status]}
        </span>
      </div>

      {error && (
        <p className="mt-2 text-xs text-red-700 dark:text-red-300">{error}</p>
      )}

      {action === "publish" && !canPublish && (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          Close the live week before publishing this one.
        </p>
      )}

      {action && (action === "close" || canPublish) && (
        <div className="mt-3">
          {confirm ? (
            <div className="flex gap-2">
              <button
                disabled={busy}
                onClick={() => act(action)}
                className={`font-heading flex-1 rounded-xl text-white font-bold py-2 text-sm disabled:opacity-50 ${
                  action === "close" ? "bg-red-600" : "bg-emerald-600"
                }`}
              >
                {busy
                  ? "Saving…"
                  : action === "close"
                    ? "Yes, close it"
                    : "Yes, publish"}
              </button>
              <button
                disabled={busy}
                onClick={() => setConfirm(false)}
                className="font-heading flex-1 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 text-sm"
              >
                Cancel
              </button>
            </div>
          ) : (
            <>
              <button
                onClick={() => setConfirm(true)}
                className="font-heading w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 text-sm"
              >
                {action === "close" ? "Close week" : "Publish to members"}
              </button>
              <p className="mt-1.5 text-[11px] text-slate-400">
                {action === "close"
                  ? "Members can no longer submit for this week."
                  : "Members will see this as the current reading."}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
