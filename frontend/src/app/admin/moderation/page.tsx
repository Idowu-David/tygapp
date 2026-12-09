// src/app/admin/moderation/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";

// Leader moderation: open chat reports.
//   GET    /chat/reports               -> open reports, each with its message
//   DELETE /chat/messages/:id          -> delete the message (closes its reports,
//                                         disappears live for everyone)
//   PATCH  /chat/reports/:id/dismiss   -> keep the message, close the report
// Reports are grouped by message, so one message reported by several people
// shows once.

type ReportedMessage = {
  id: string;
  roomId: string;
  displayName: string;
  text: string | null;
  deleted: boolean;
  createdAt: string;
};

type Report = {
  id: string;
  reason: string;
  note: string | null;
  createdAt: string;
  reporter: string;
  message: ReportedMessage | null;
};

type Group = { message: ReportedMessage | null; reports: Report[] };

const REASON_LABEL: Record<string, string> = {
  inappropriate: "Inappropriate",
  bullying: "Bullying",
  spam: "Spam",
  off_topic: "Off topic",
  other: "Other",
};

function roomLabel(roomId: string) {
  return roomId === "general" ? "Club chat" : "Reading week room";
}

function when(iso: string) {
  return new Date(iso).toLocaleString("en-NG", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function errorText(err: unknown) {
  return err instanceof ApiError
    ? err.message
    : "Could not reach the server. Check your connection.";
}

function groupByMessage(reports: Report[]): Group[] {
  const groups = new Map<string, Group>();
  for (const r of reports) {
    const key = r.message?.id ?? `missing-${r.id}`;
    const g = groups.get(key) ?? { message: r.message, reports: [] };
    g.reports.push(r);
    groups.set(key, g);
  }
  // Most-reported first, then newest.
  return [...groups.values()].sort(
    (a, b) =>
      b.reports.length - a.reports.length ||
      b.reports[0].createdAt.localeCompare(a.reports[0].createdAt),
  );
}

export default function ModerationPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const isLeader = user?.role === "leader" || user?.role === "admin";

  const [reports, setReports] = useState<Report[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [handled, setHandled] = useState(0);

  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    else if (!isLeader) router.replace("/home");
  }, [userLoading, user, isLeader, router]);

  useEffect(() => {
    if (!isLeader) return;
    let cancelled = false;
    apiRequest<Report[]>("/chat/reports")
      .then((list) => {
        if (!cancelled) setReports(list);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorText(err));
      });
    return () => {
      cancelled = true;
    };
  }, [isLeader]);

  function removeReports(ids: string[]) {
    setReports((prev) => (prev ?? []).filter((r) => !ids.includes(r.id)));
    setHandled((n) => n + 1);
  }

  if (userLoading || !user || !isLeader) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  const groups = reports ? groupByMessage(reports) : [];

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
          Chat reports
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Messages members have flagged. Delete anything that breaks the club
          promise; keep it if it&apos;s fine.
        </p>

        {loadError && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {loadError}
          </p>
        )}

        {!reports && !loadError && (
          <p className="mt-6 text-sm text-center text-slate-400">Loading…</p>
        )}

        {reports && groups.length === 0 && (
          <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-center">
            <p className="text-2xl">✅</p>
            <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">
              {handled > 0
                ? `All clear. You handled ${handled} today.`
                : "No open reports."}
            </p>
          </div>
        )}

        <div className="space-y-4 mt-4">
          {groups.map((g) => (
            <ReportCard
              key={g.message?.id ?? g.reports[0].id}
              group={g}
              onResolved={() => removeReports(g.reports.map((r) => r.id))}
            />
          ))}
        </div>
      </div>

      <AppNav />
    </div>
  );
}

function ReportCard({
  group,
  onResolved,
}: {
  group: Group;
  onResolved: () => void;
}) {
  const { message, reports } = group;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Deleting closes every open report on the message server-side.
  async function deleteMessage() {
    if (!message) return;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/chat/messages/${message.id}`, { method: "DELETE" });
      onResolved();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  // Keeping the message: dismiss each report on it.
  async function dismissAll() {
    setBusy(true);
    setError(null);
    try {
      for (const r of reports) {
        await apiRequest(`/chat/reports/${r.id}/dismiss`, { method: "PATCH" });
      }
      onResolved();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  const gone = !message || message.deleted;

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
      {message ? (
        <>
          <div className="flex justify-between items-start gap-2">
            <p className="font-heading font-bold text-indigo-950 dark:text-white">
              {message.displayName}
            </p>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 text-right flex-none">
              {roomLabel(message.roomId)}
              <br />
              {when(message.createdAt)}
            </span>
          </div>
          <p
            className={`mt-2 rounded-xl px-3 py-2 text-sm break-words ${
              gone
                ? "italic text-slate-400 bg-slate-100 dark:bg-slate-800 border border-dashed border-slate-300 dark:border-slate-700"
                : "text-slate-800 dark:text-slate-100 bg-slate-50 dark:bg-slate-800/60"
            }`}
          >
            {gone ? "Already deleted" : message.text}
          </p>
        </>
      ) : (
        <p className="text-sm italic text-slate-400">
          The reported message no longer exists.
        </p>
      )}

      <div className="mt-3">
        <p className="text-xs font-bold text-red-700 dark:text-red-300">
          🚩 Reported {reports.length === 1 ? "once" : `${reports.length} times`}
        </p>
        <ul className="mt-1 space-y-1">
          {reports.map((r) => (
            <li key={r.id} className="text-xs text-slate-600 dark:text-slate-300">
              <span className="font-semibold">
                {REASON_LABEL[r.reason] ?? r.reason}
              </span>{" "}
              · {r.reporter}
              {r.note ? <span className="italic"> — “{r.note}”</span> : null}
            </li>
          ))}
        </ul>
      </div>

      {error && (
        <p className="mt-3 text-xs text-red-700 dark:text-red-300">{error}</p>
      )}

      {gone ? (
        <button
          disabled={busy}
          onClick={dismissAll}
          className="font-heading w-full mt-4 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2.5 text-sm disabled:opacity-50"
        >
          Close report{reports.length > 1 ? "s" : ""}
        </button>
      ) : confirmDelete ? (
        <div className="mt-4 flex gap-2">
          <button
            disabled={busy}
            onClick={deleteMessage}
            className="font-heading flex-1 rounded-xl bg-red-600 text-white font-bold py-2.5 text-sm disabled:opacity-50"
          >
            {busy ? "Deleting…" : "Yes, delete it"}
          </button>
          <button
            disabled={busy}
            onClick={() => setConfirmDelete(false)}
            className="font-heading flex-1 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2.5 text-sm"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-4 flex gap-2">
          <button
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
            className="font-heading flex-1 rounded-xl bg-red-600 text-white font-bold py-2.5 text-sm disabled:opacity-50"
          >
            Delete message
          </button>
          <button
            disabled={busy}
            onClick={dismissAll}
            className="font-heading flex-1 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2.5 text-sm disabled:opacity-50"
          >
            {busy ? "Saving…" : "Keep it"}
          </button>
        </div>
      )}
    </div>
  );
}
