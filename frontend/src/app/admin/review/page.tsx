// src/app/admin/review/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";

// Leader review queue.
//   GET  /submissions/pending        -> every submission not yet reviewed (flagged first)
//   POST /submissions/:id/review     -> { action: "approve" }
//                                       { action: "remove", takeawayIndex, reason }
//                                       { action: "star", takeawayIndex }
// Removing points sets the submission to "adjusted", which drops it from the
// server's queue — so cards stay on screen, updated in place, until the
// leader taps Done (approve).

type Takeaway = {
  text: string;
  valid: boolean;
  flagged: boolean;
  flagReason?: string;
  starBonus: boolean;
  removed: boolean;
};

type Pending = {
  _id: string;
  userId: { _id: string; firstName: string; lastName: string } | null;
  scheduleId: { _id: string; title: string; weekKey: string } | null;
  takeaways: Takeaway[];
  applyText?: string;
  submittedAt: string;
  onTime: boolean;
  reviewStatus: "auto_approved" | "needs_review" | "approved" | "adjusted";
  pointsAwarded: number;
};

type ReviewBody =
  | { action: "approve" }
  | { action: "remove"; takeawayIndex: number; reason: string }
  | { action: "star"; takeawayIndex: number };

function errorText(err: unknown) {
  return err instanceof ApiError
    ? err.message
    : "Could not reach the server. Check your connection.";
}

export default function AdminReviewPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const isLeader = user?.role === "leader" || user?.role === "admin";

  const [items, setItems] = useState<Pending[] | null>(null);
  const [done, setDone] = useState<string[]>([]); // approved this session
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    else if (!isLeader) router.replace("/home");
  }, [userLoading, user, isLeader, router]);

  useEffect(() => {
    if (!isLeader) return;
    let cancelled = false;
    apiRequest<Pending[]>("/submissions/pending")
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [isLeader]);

  // Apply one review action; on success merge the server's copy into the card
  // (the response isn't populated, so keep the member/week we already have).
  async function review(id: string, body: ReviewBody) {
    const updated = await apiRequest<Pending>(`/submissions/${id}/review`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    setItems((prev) =>
      (prev ?? []).map((s) =>
        s._id === id
          ? {
              ...s,
              takeaways: updated.takeaways,
              reviewStatus: updated.reviewStatus,
              pointsAwarded: updated.pointsAwarded,
            }
          : s,
      ),
    );
    if (body.action === "approve") setDone((d) => [...d, id]);
  }

  if (userLoading || !user || !isLeader) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  const open = (items ?? []).filter((s) => !done.includes(s._id));

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <Link
          href="/admin"
          className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 underline"
        >
          ← Back
        </Link>
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white mt-2">
          Review queue
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Every review comes here, flagged ones first. Points are already
          counted. Remove a takeaway only if it shouldn&apos;t count, then tap
          Done.
        </p>

        {loadError && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {loadError}
          </p>
        )}

        {!items && !loadError && (
          <p className="mt-6 text-sm text-center text-slate-400">Loading…</p>
        )}

        {items && open.length === 0 && (
          <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-center">
            <p className="text-2xl">✅</p>
            <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">
              {done.length > 0
                ? `All caught up. You reviewed ${done.length} today.`
                : "Nothing to review right now."}
            </p>
          </div>
        )}

        <div className="space-y-4 mt-4">
          {open.map((s) => (
            <SubmissionCard
              key={s._id}
              submission={s}
              isOwn={s.userId?._id === user.id}
              onReview={(body) => review(s._id, body)}
            />
          ))}
        </div>
      </div>

      <AppNav />
    </div>
  );
}

function SubmissionCard({
  submission: s,
  isOwn,
  onReview,
}: {
  submission: Pending;
  isOwn: boolean;
  onReview: (body: ReviewBody) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const [reason, setReason] = useState("");

  async function run(body: ReviewBody) {
    setBusy(true);
    setError(null);
    try {
      await onReview(body);
      setRemoving(null);
      setReason("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const name = s.userId
    ? `${s.userId.firstName} ${s.userId.lastName}`
    : "Former member";
  const submitted = new Date(s.submittedAt).toLocaleString("en-NG", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
      <div className="flex justify-between items-start gap-2">
        <div className="min-w-0">
          <p className="font-heading font-bold text-indigo-950 dark:text-white truncate">
            {name}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {s.scheduleId?.title ?? "Unknown week"} · {submitted}
            {s.onTime ? "" : " · late"}
          </p>
        </div>
        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-900 dark:text-amber-200 flex-none">
          {s.pointsAwarded} pts
        </span>
      </div>

      <ol className="mt-3 space-y-3">
        {s.takeaways.map((t, i) => {
          const earning = t.valid && !t.removed;
          return (
            <li
              key={i}
              className={`rounded-xl p-2.5 text-sm ${
                t.flagged && !t.removed
                  ? "bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800"
                  : "bg-slate-50 dark:bg-slate-800/50"
              }`}
            >
              <p
                className={`text-slate-800 dark:text-slate-100 ${t.removed ? "line-through opacity-60" : ""}`}
              >
                {t.text}
              </p>
              <p className="text-[11px] mt-1 text-slate-500 dark:text-slate-400">
                {t.removed
                  ? "Points removed"
                  : !t.valid
                    ? "Didn't count (too short or repeated)"
                    : "2 pts"}
                {t.starBonus ? " · ⭐ +1" : ""}
                {t.flagged && !t.removed ? (
                  <span className="text-amber-800 dark:text-amber-300 font-semibold">
                    {" "}
                    · 🚩 {t.flagReason ?? "Flagged"}
                  </span>
                ) : null}
              </p>

              {!isOwn && earning && removing !== i && (
                <div className="flex gap-2 mt-2">
                  {!t.starBonus && (
                    <button
                      disabled={busy}
                      onClick={() => run({ action: "star", takeawayIndex: i })}
                      className="text-xs font-bold px-3 py-1.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 disabled:opacity-50"
                    >
                      ⭐ Star
                    </button>
                  )}
                  <button
                    disabled={busy}
                    onClick={() => {
                      setRemoving(i);
                      setReason("");
                    }}
                    className="text-xs font-bold px-3 py-1.5 rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 disabled:opacity-50"
                  >
                    Remove points
                  </button>
                </div>
              )}

              {removing === i && (
                <div className="mt-2 space-y-2">
                  <input
                    autoFocus
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason (the member won't see this)"
                    className="w-full rounded-lg border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 text-xs focus:border-red-400 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      disabled={busy || reason.trim().length < 3}
                      onClick={() =>
                        run({
                          action: "remove",
                          takeawayIndex: i,
                          reason: reason.trim(),
                        })
                      }
                      className="text-xs font-bold px-3 py-1.5 rounded-full bg-red-600 text-white disabled:opacity-40"
                    >
                      Remove 2 pts
                    </button>
                    <button
                      onClick={() => setRemoving(null)}
                      className="text-xs px-2 text-slate-500 underline"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {s.applyText && (
        <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
            How they&apos;ll live it out
          </p>
          <p className="text-sm text-slate-700 dark:text-slate-200 mt-0.5">
            {s.applyText}
          </p>
        </div>
      )}

      {error && (
        <p className="mt-3 text-xs text-red-700 dark:text-red-300">{error}</p>
      )}

      {isOwn ? (
        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          This is your own review. Another leader needs to check it.
        </p>
      ) : (
        <button
          disabled={busy}
          onClick={() => run({ action: "approve" })}
          className="font-heading w-full mt-4 rounded-xl bg-amber-400 dark:bg-amber-500 text-white font-bold py-2.5 text-sm disabled:opacity-50"
        >
          Done, mark as reviewed
        </button>
      )}
    </div>
  );
}
