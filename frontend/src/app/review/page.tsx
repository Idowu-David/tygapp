// src/app/review/page.tsx
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";

// TODO: replace with real calls once these endpoints exist:
//   GET  /chapters/:id/submission        -> load a saved draft, if any
//   PUT  /chapters/:id/submission/draft  -> autosave as the member types
//   POST /chapters/:id/submission        -> final submit, returns points breakdown

const MIN_WORDS = 10;
const STATUSES = ["Not started", "Reading", "Finished"] as const;
type ReadingStatus = (typeof STATUSES)[number];

function wordCount(s: string) {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

export default function ReviewPage() {
  const router = useRouter();

  const [status, setStatus] = useState<ReadingStatus>("Reading");
  const [percent, setPercent] = useState(42);
  const [takeaways, setTakeaways] = useState(["", "", "", "", ""]);
  const [applyText, setApplyText] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const validFlags = takeaways.map((t) => wordCount(t) >= MIN_WORDS);
  const validCount = validFlags.filter(Boolean).length;
  const applyValid = wordCount(applyText) >= 5;

  // same scoring shape as the mockup: 2 pts per valid takeaway, +2 for a valid
  // "apply this week" answer, +1 for the on-time check-in already earned this week
  const scoreSoFar = useMemo(
    () => validCount * 2 + (applyValid ? 2 : 0) + 1,
    [validCount, applyValid],
  );

  function handleStatusChange(next: ReadingStatus) {
    setStatus(next);
    if (next === "Not started") setPercent(0);
    if (next === "Finished") setPercent(100);
  }

  function updateTakeaway(i: number, value: string) {
    setTakeaways((prev) => prev.map((t, idx) => (idx === i ? value : t)));
  }

  async function handleSubmit() {
    setSubmitting(true);
    // TODO: await apiRequest(`/chapters/${chapterId}/submission`, { method: "POST", body: JSON.stringify({ takeaways, applyText }) });
    await new Promise((r) => setTimeout(r, 400)); // placeholder delay, remove once wired to the real request
    router.push("/board");
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors pb-40">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white">
          Review Chapter 4
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Tell us where you are, then share 5 things you learnt.
        </p>

        {/* reading status */}
        <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="font-heading font-bold text-indigo-950 dark:text-white mb-2">
            Reading status
          </h2>
          <div className="flex gap-2">
            {STATUSES.map((s) => (
              <button
                key={s}
                onClick={() => handleStatusChange(s)}
                className={`flex-1 rounded-xl border-2 py-2.5 text-xs font-bold
                  ${
                    status === s
                      ? "border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
              >
                {s}
              </button>
            ))}
          </div>

          <label className="flex justify-between text-xs text-slate-500 dark:text-slate-400 mt-4 mb-1">
            <span>How much have you read?</span>
            <span className="font-bold text-slate-900 dark:text-slate-100">
              {percent}%
            </span>
          </label>
          <input
            type="range"
            min={0}
            max={100}
            value={percent}
            onChange={(e) => setPercent(Number(e.target.value))}
            className="w-full accent-emerald-500"
          />
        </div>

        {/* takeaways */}
        <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="font-heading font-bold text-indigo-950 dark:text-white">
            5 things I learnt
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-3">
            2 points each. Write at least {MIN_WORDS} words in your own words.
          </p>

          {takeaways.map((text, i) => {
            const valid = validFlags[i];
            const count = wordCount(text);
            return (
              <div key={i} className="mb-3">
                <label className="flex justify-between text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                  <span>Takeaway {i + 1}</span>
                  <span
                    className={
                      valid
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-400"
                    }
                  >
                    {valid ? "2 pts ✓" : `${count} / ${MIN_WORDS} words`}
                  </span>
                </label>
                <textarea
                  value={text}
                  onChange={(e) => updateTakeaway(i, e.target.value)}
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
                applyValid
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-400"
              }
            >
              {applyValid ? "+2 pts" : "+2 pts"}
            </span>
          </label>
          <textarea
            value={applyText}
            onChange={(e) => setApplyText(e.target.value)}
            placeholder="One thing I will do differently"
            rows={2}
            className={`w-full rounded-xl border-2 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100
              px-3 py-2 text-sm focus:outline-none
              ${applyValid ? "border-emerald-400" : "border-slate-200 dark:border-slate-700"}`}
          />
        </div>
      </div>

      {/* sticky score bar, sits above the bottom nav */}
      <div className="fixed bottom-16 left-0 right-0 z-30 px-4">
        <div className="max-w-sm mx-auto rounded-2xl bg-indigo-950 dark:bg-indigo-900 text-white px-4 py-3 flex justify-between items-center shadow-lg">
          <div>
            <p className="text-xs text-indigo-200">Points so far</p>
            <p className="font-heading text-2xl font-extrabold text-amber-400">
              {scoreSoFar}
            </p>
          </div>
          <p className="text-xs text-indigo-200">{validCount} of 5 takeaways</p>
        </div>
        <button
          onClick={handleSubmit}
          disabled={validCount < 5 || submitting}
          className="font-heading w-full mt-2 rounded-xl bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold py-3 text-sm disabled:opacity-40"
        >
          {submitting ? "Submitting…" : "Submit review"}
        </button>
      </div>

      <AppNav />
    </div>
  );
}
