// src/app/admin/weeks/new/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";

// New reading week (leader).
//   GET   /chapters/current-book            -> book + chapters, each with the
//                                               weeks it's already in
//   GET   /reading-schedule                 -> existing weeks (week-key clashes,
//                                               default dates, "Week N" title)
//   POST  /reading-schedule                 -> creates a draft
//   PATCH /reading-schedule/:id/publish     -> only for "Create and publish"
// The server derives weekKey from startDay (one week per ISO week), so the
// form previews it and warns before a clash instead of after a 409.

type Chapter = {
  id: string;
  number: number;
  title: string;
  keyScripture: string[];
  scheduledIn: { weekKey: string; status: "draft" | "published" | "closed" }[];
};

type BookData = {
  book: { id: string; title: string; author: string };
  chapters: Chapter[];
};

type Schedule = {
  _id: string;
  title: string;
  weekKey: string;
  status: "draft" | "published" | "closed";
  deadline: string;
};

const MAX_QUESTION = 300;

// Same algorithm as getISOWeekKey on the server (local calendar date).
function isoWeekKey(date: Date) {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(
    ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${d.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

// <input type="date"> speaks "YYYY-MM-DD" in local time.
function toInputDate(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function fromInputDate(value: string, time = "00:00") {
  return new Date(`${value}T${time}:00`);
}

function addDays(d: Date, n: number) {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
}

// The day after the latest week's deadline (or today if that's past), then
// moved forward to the first day whose ISO week has no schedule yet — a week
// ending on a Saturday would otherwise default to a Sunday in the same week.
function defaultStart(schedules: Schedule[]) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const latest = schedules
    .map((s) => new Date(s.deadline))
    .sort((a, b) => b.getTime() - a.getTime())[0];
  let start = today;
  if (latest) {
    const next = addDays(latest, 1);
    next.setHours(0, 0, 0, 0);
    if (next > today) start = next;
  }
  const taken = new Set(schedules.map((s) => s.weekKey));
  for (let i = 0; i < 7 && taken.has(isoWeekKey(start)); i++) {
    start = addDays(start, 1);
  }
  return start;
}

function chapterLabel(selected: Chapter[]) {
  if (selected.length === 0) return "";
  const nums = selected.map((c) => c.number).sort((a, b) => a - b);
  const contiguous = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
  if (nums.length === 1) return `Chapter ${nums[0]}`;
  return contiguous
    ? `Chapters ${nums[0]}–${nums[nums.length - 1]}`
    : `Chapters ${nums.join(", ")}`;
}

function shortDay(d: Date) {
  return d.toLocaleDateString("en-NG", {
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

export default function NewWeekPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const isLeader = user?.role === "leader" || user?.role === "admin";

  const [data, setData] = useState<BookData | null>(null);
  const [schedules, setSchedules] = useState<Schedule[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [chapterIds, setChapterIds] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [titleTouched, setTitleTouched] = useState(false);
  const [question, setQuestion] = useState("");
  const [startDay, setStartDay] = useState("");
  const [deadlineDay, setDeadlineDay] = useState("");
  const [deadlineTime, setDeadlineTime] = useState("23:59");

  const [saving, setSaving] = useState<"draft" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    else if (!isLeader) router.replace("/home");
  }, [userLoading, user, isLeader, router]);

  useEffect(() => {
    if (!isLeader) return;
    let cancelled = false;
    Promise.all([
      apiRequest<BookData>("/chapters/current-book"),
      apiRequest<Schedule[]>("/reading-schedule"),
    ])
      .then(([book, weeks]) => {
        if (cancelled) return;
        setData(book);
        setSchedules(weeks);

        // Sensible defaults: the first chapter nobody has scheduled yet,
        // starting the day after the last week ends, running 7 days.
        const next = book.chapters.find((c) => c.scheduledIn.length === 0);
        if (next) setChapterIds([next.id]);
        const start = defaultStart(weeks);
        setStartDay(toInputDate(start));
        setDeadlineDay(toInputDate(addDays(start, 6)));
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [isLeader]);

  if (userLoading || !user || !isLeader) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  const chapters = data?.chapters ?? [];
  const selected = chapters.filter((c) => chapterIds.includes(c.id));
  const suggestedTitle =
    schedules && selected.length > 0
      ? `Week ${schedules.length + 1}: ${chapterLabel(selected)}`
      : "";
  const effectiveTitle = titleTouched ? title : suggestedTitle;

  const start = startDay ? fromInputDate(startDay) : null;
  const deadline = deadlineDay ? fromInputDate(deadlineDay, deadlineTime) : null;
  const weekKey = start ? isoWeekKey(start) : null;
  const clash = schedules?.find((s) => s.weekKey === weekKey) ?? null;
  const liveWeek = schedules?.find((s) => s.status === "published") ?? null;

  const problems: string[] = [];
  if (selected.length === 0) problems.push("Pick at least one chapter.");
  if (!effectiveTitle.trim()) problems.push("Give the week a title.");
  if (!question.trim()) problems.push("Add a discussion question.");
  if (!start || !deadline) problems.push("Set the start day and deadline.");
  else if (deadline <= start)
    problems.push("The deadline must be after the start day.");
  if (clash)
    problems.push(
      `${weekKey} already has “${clash.title}”. Pick a start day in another week.`,
    );

  function toggleChapter(id: string) {
    setChapterIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function save(mode: "draft" | "publish") {
    if (!data || !start || !deadline || problems.length > 0) return;
    setSaving(mode);
    setError(null);
    try {
      const created = await apiRequest<Schedule>("/reading-schedule", {
        method: "POST",
        body: JSON.stringify({
          bookId: data.book.id,
          // Keep reading order regardless of tap order.
          chapterIds: selected.map((c) => c.id),
          title: effectiveTitle.trim(),
          discussionQuestion: question.trim(),
          startDay: start.toISOString(),
          deadline: deadline.toISOString(),
        }),
      });
      if (mode === "publish") {
        try {
          await apiRequest(`/reading-schedule/${created._id}/publish`, {
            method: "PATCH",
          });
        } catch (err) {
          // The draft exists; say so rather than implying nothing was saved.
          setError(
            `Saved as a draft, but publishing failed: ${errorText(err)} You can publish it from Leader tools.`,
          );
          setSaving(null);
          return;
        }
      }
      router.push("/admin");
    } catch (err) {
      setError(errorText(err));
      setSaving(null);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500";
  const labelClass =
    "font-heading block text-sm font-bold text-indigo-950 dark:text-white";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <Link
          href="/admin"
          className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 underline"
        >
          ← Back
        </Link>
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white mt-2">
          New reading week
        </h1>
        {data && (
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {data.book.title} · {data.book.author}
          </p>
        )}

        {loadError && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {loadError}
          </p>
        )}
        {!data && !loadError && (
          <p className="mt-6 text-sm text-center text-slate-400">Loading…</p>
        )}

        {data && chapters.length === 0 && (
          <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
            This book has no chapters yet. An admin needs to add them first.
          </p>
        )}

        {data && chapters.length > 0 && (
          <div className="space-y-6 mt-6">
            {/* Chapters */}
            <section>
              <p className={labelClass}>Chapters</p>
              <div className="mt-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {chapters.map((c) => {
                  const on = chapterIds.includes(c.id);
                  const used = c.scheduledIn[0];
                  return (
                    <label
                      key={c.id}
                      className="flex items-start gap-3 px-4 py-3 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggleChapter(c.id)}
                        className="mt-1 h-4 w-4 accent-indigo-700"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold text-slate-900 dark:text-white">
                          {c.number}. {c.title}
                        </span>
                        {used && (
                          <span className="block text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                            Already in {used.weekKey}
                            {used.status === "draft" ? " (draft)" : ""}
                            {c.scheduledIn.length > 1
                              ? ` +${c.scheduledIn.length - 1} more`
                              : ""}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Title */}
            <section>
              <label htmlFor="title" className={labelClass}>
                Title
              </label>
              <input
                id="title"
                value={effectiveTitle}
                onChange={(e) => {
                  setTitleTouched(true);
                  setTitle(e.target.value);
                }}
                maxLength={80}
                className={`${inputClass} mt-2`}
              />
              {titleTouched && suggestedTitle && title !== suggestedTitle && (
                <button
                  type="button"
                  onClick={() => setTitleTouched(false)}
                  className="mt-1 text-[11px] text-indigo-700 dark:text-indigo-300 underline"
                >
                  Use “{suggestedTitle}”
                </button>
              )}
            </section>

            {/* Discussion question */}
            <section>
              <label htmlFor="question" className={labelClass}>
                Discussion question
              </label>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                One question for the whole week, even across chapters.
              </p>
              <textarea
                id="question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={MAX_QUESTION}
                rows={3}
                placeholder="What is one thing this chapter asks you to change?"
                className={`${inputClass} mt-2 resize-none`}
              />
              <p className="text-[11px] text-right text-slate-400">
                {question.length}/{MAX_QUESTION}
              </p>
            </section>

            {/* Dates */}
            <section>
              <p className={labelClass}>Dates</p>
              <div className="grid grid-cols-2 gap-3 mt-2">
                <div>
                  <label
                    htmlFor="start"
                    className="text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    Starts
                  </label>
                  <input
                    id="start"
                    type="date"
                    value={startDay}
                    onChange={(e) => setStartDay(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label
                    htmlFor="deadline"
                    className="text-[11px] text-slate-500 dark:text-slate-400"
                  >
                    Due
                  </label>
                  <input
                    id="deadline"
                    type="date"
                    value={deadlineDay}
                    onChange={(e) => setDeadlineDay(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <label
                  htmlFor="deadlineTime"
                  className="text-[11px] text-slate-500 dark:text-slate-400"
                >
                  Due at
                </label>
                <input
                  id="deadlineTime"
                  type="time"
                  value={deadlineTime}
                  onChange={(e) => setDeadlineTime(e.target.value)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm text-slate-900 dark:text-white"
                />
              </div>
              {start && deadline && deadline > start && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                  {weekKey} · {shortDay(start)} → {shortDay(deadline)}{" "}
                  {deadlineTime}
                </p>
              )}
            </section>

            {/* Problems / errors */}
            {problems.length > 0 && (
              <ul className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-lg px-3 py-2 space-y-0.5">
                {problems.map((p) => (
                  <li key={p}>• {p}</li>
                ))}
              </ul>
            )}
            {error && (
              <p className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            {/* Actions */}
            <div className="space-y-2">
              <button
                disabled={problems.length > 0 || saving !== null || !!liveWeek}
                onClick={() => save("publish")}
                className="font-heading w-full rounded-xl bg-indigo-950 dark:bg-indigo-800 text-white font-bold py-3 text-sm disabled:opacity-40"
              >
                {saving === "publish" ? "Publishing…" : "Create and publish"}
              </button>
              {liveWeek && (
                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                  “{liveWeek.title}” is still published. Close it from Leader
                  tools to publish another, or save this as a draft.
                </p>
              )}
              <button
                disabled={problems.length > 0 || saving !== null}
                onClick={() => save("draft")}
                className="font-heading w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-3 text-sm disabled:opacity-40"
              >
                {saving === "draft" ? "Saving…" : "Save as draft"}
              </button>
            </div>
          </div>
        )}
      </div>

      <AppNav />
    </div>
  );
}
