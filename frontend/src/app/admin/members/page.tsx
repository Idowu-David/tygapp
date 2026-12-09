// src/app/admin/members/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";

// Member management (leaders and admins).
//   GET   /members               -> everyone in the club (emails: admins only)
//   PATCH /members/:id/status    -> { status: active | muted | deactivated }
//   PATCH /members/:id/role      -> { role: user | leader }   (admin)
// What each person may do mirrors member.service.ts:
//   leader: mute/unmute plain members
//   admin:  mute, make/remove leader, deactivate/reactivate members & leaders
//   nobody: change themselves or an admin
// The server enforces all of this; the page only hides what would be refused.

type Role = "user" | "leader" | "admin";
type Status = "active" | "muted" | "deactivated";

type Member = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  role: Role;
  status: Status;
  joinedAt: string;
  totalPoints: number;
  weeklyStreak: number;
  isMe: boolean;
};

type Filter = "all" | "leaders" | "muted" | "deactivated";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "leaders", label: "Leaders" },
  { key: "muted", label: "Muted" },
  { key: "deactivated", label: "Deactivated" },
];

const COLORS = [
  "bg-indigo-600",
  "bg-emerald-600",
  "bg-amber-500",
  "bg-rose-500",
  "bg-sky-600",
  "bg-violet-600",
];

function colorFor(name: string) {
  return COLORS[(name.charCodeAt(0) || 0) % COLORS.length];
}

function joined(iso: string) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("en-NG", {
    month: "short",
    year: "numeric",
  });
}

function errorText(err: unknown) {
  return err instanceof ApiError
    ? err.message
    : "Could not reach the server. Check your connection.";
}

function matches(m: Member, filter: Filter, q: string) {
  if (filter === "leaders" && m.role === "user") return false;
  if (filter === "muted" && m.status !== "muted") return false;
  if (filter === "deactivated" && m.status !== "deactivated") return false;
  if (!q) return true;
  const hay = `${m.firstName} ${m.lastName} ${m.email ?? ""}`.toLowerCase();
  return hay.includes(q.toLowerCase());
}

export default function MembersPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const isLeader = user?.role === "leader" || user?.role === "admin";
  const isAdmin = user?.role === "admin";

  const [members, setMembers] = useState<Member[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    else if (!isLeader) router.replace("/home");
  }, [userLoading, user, isLeader, router]);

  useEffect(() => {
    if (!isLeader) return;
    let cancelled = false;
    apiRequest<Member[]>("/members")
      .then((list) => !cancelled && setMembers(list))
      .catch((err) => !cancelled && setLoadError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [isLeader]);

  function applyUpdate(id: string, patch: Partial<Member>) {
    setMembers((prev) =>
      (prev ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)),
    );
  }

  if (userLoading || !user || !isLeader) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  const list = members ?? [];
  const shown = list.filter((m) => matches(m, filter, query.trim()));
  const counts = {
    total: list.filter((m) => m.status !== "deactivated").length,
    leaders: list.filter((m) => m.role === "leader").length,
    muted: list.filter((m) => m.status === "muted").length,
  };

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
          Members
        </h1>
        {members && (
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {counts.total} active · {counts.leaders} leader
            {counts.leaders === 1 ? "" : "s"}
            {counts.muted > 0 ? ` · ${counts.muted} muted` : ""}
          </p>
        )}

        {loadError && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {loadError}
          </p>
        )}
        {!members && !loadError && (
          <p className="mt-6 text-sm text-center text-slate-400">Loading…</p>
        )}

        {members && (
          <>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isAdmin ? "Search name or email" : "Search by name"}
              className="mt-4 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex gap-2 mt-3 overflow-x-auto">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setFilter(f.key)}
                  className={`flex-none rounded-full px-3 py-1 text-xs font-semibold border ${
                    filter === f.key
                      ? "bg-indigo-950 dark:bg-indigo-800 text-white border-indigo-950 dark:border-indigo-700"
                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {shown.length === 0 && (
                <p className="p-4 text-sm text-center text-slate-500 dark:text-slate-400">
                  No one matches.
                </p>
              )}
              {shown.map((m) => (
                <MemberRow
                  key={m.id}
                  member={m}
                  viewerIsAdmin={isAdmin}
                  open={openId === m.id}
                  onToggle={() => setOpenId(openId === m.id ? null : m.id)}
                  onUpdated={(patch) => applyUpdate(m.id, patch)}
                />
              ))}
            </div>

            {!isAdmin && (
              <p className="text-[11px] text-slate-400 mt-3">
                Leaders can mute and unmute members. Ask an admin to change
                roles or deactivate an account.
              </p>
            )}
          </>
        )}
      </div>

      <AppNav />
    </div>
  );
}

function Badge({ tone, children }: { tone: string; children: React.ReactNode }) {
  return (
    <span className={`text-[10px] font-bold rounded-full px-1.5 py-0.5 ${tone}`}>
      {children}
    </span>
  );
}

function MemberRow({
  member: m,
  viewerIsAdmin,
  open,
  onToggle,
  onUpdated,
}: {
  member: Member;
  viewerIsAdmin: boolean;
  open: boolean;
  onToggle: () => void;
  onUpdated: (patch: Partial<Member>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"deactivate" | "role" | null>(null);

  const locked = m.isMe || m.role === "admin";
  const canMute =
    !locked && m.status !== "deactivated" && (viewerIsAdmin || m.role === "user");
  const canAdmin = !locked && viewerIsAdmin;
  const gone = m.status === "deactivated";

  async function run(
    path: "status" | "role",
    body: Record<string, string>,
  ) {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ role: Role; status: Status }>(
        `/members/${m.id}/${path}`,
        { method: "PATCH", body: JSON.stringify(body) },
      );
      onUpdated({ role: res.role, status: res.status });
      setConfirm(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const actionBtn =
    "font-heading rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 text-xs disabled:opacity-40";

  return (
    <div className={gone ? "opacity-60" : ""}>
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-4 py-3 text-left"
        aria-expanded={open}
      >
        <span
          className={`flex-none w-9 h-9 rounded-full ${colorFor(m.firstName)} text-white text-sm font-bold flex items-center justify-center`}
        >
          {m.firstName[0]?.toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 flex-wrap">
            <span className="text-sm font-semibold text-slate-900 dark:text-white">
              {m.firstName} {m.lastName}
            </span>
            {m.isMe && <Badge tone="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">You</Badge>}
            {m.role === "admin" && <Badge tone="bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">Admin</Badge>}
            {m.role === "leader" && <Badge tone="bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">Leader</Badge>}
            {m.status === "muted" && <Badge tone="bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">Muted</Badge>}
            {gone && <Badge tone="bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">Deactivated</Badge>}
          </span>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {m.role === "admin"
              ? m.email ?? "Runs the club"
              : `${m.totalPoints} pts · ${m.weeklyStreak}-week streak${m.email ? ` · ${m.email}` : ""}`}
          </span>
        </span>
        <span className="flex-none text-slate-400 text-xs">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="px-4 pb-4">
          <p className="text-[11px] text-slate-400">Joined {joined(m.joinedAt)}</p>

          {locked && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              {m.isMe
                ? "This is you. Someone else has to change your account."
                : "Admin accounts can't be changed here."}
            </p>
          )}

          {!locked && !canMute && !canAdmin && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              Only an admin can change {gone ? "a deactivated account" : "a leader"}.
            </p>
          )}

          {(canMute || canAdmin) && confirm === null && (
            <div className="grid grid-cols-2 gap-2 mt-3">
              {canMute && (
                <button
                  disabled={busy}
                  onClick={() =>
                    run("status", { status: m.status === "muted" ? "active" : "muted" })
                  }
                  className={actionBtn}
                >
                  {m.status === "muted" ? "Unmute" : "Mute in chat"}
                </button>
              )}
              {canAdmin && !gone && (
                <button disabled={busy} onClick={() => setConfirm("role")} className={actionBtn}>
                  {m.role === "leader" ? "Remove leader" : "Make leader"}
                </button>
              )}
              {canAdmin &&
                (gone ? (
                  <button
                    disabled={busy}
                    onClick={() => run("status", { status: "active" })}
                    className={`${actionBtn} col-span-2`}
                  >
                    Reactivate account
                  </button>
                ) : (
                  <button
                    disabled={busy}
                    onClick={() => setConfirm("deactivate")}
                    className={`${actionBtn} text-red-700 dark:text-red-300 border-red-200 dark:border-red-900`}
                  >
                    Deactivate
                  </button>
                ))}
            </div>
          )}

          {confirm && (
            <div className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3">
              <p className="text-xs text-slate-700 dark:text-slate-200">
                {confirm === "deactivate"
                  ? `${m.firstName} will be logged out everywhere and can't sign in, chat or appear on the leaderboard. Their points are kept, and you can reactivate them later.`
                  : m.role === "leader"
                    ? `${m.firstName} loses access to Leader tools straight away.`
                    : `${m.firstName} gets Leader tools straight away: reviewing submissions, chat reports, reading weeks and muting members.`}
              </p>
              <div className="flex gap-2 mt-2">
                <button
                  disabled={busy}
                  onClick={() =>
                    confirm === "deactivate"
                      ? run("status", { status: "deactivated" })
                      : run("role", { role: m.role === "leader" ? "user" : "leader" })
                  }
                  className={`font-heading flex-1 rounded-xl text-white font-bold py-2 text-xs disabled:opacity-50 ${
                    confirm === "deactivate" ? "bg-red-600" : "bg-indigo-950 dark:bg-indigo-800"
                  }`}
                >
                  {busy ? "Saving…" : confirm === "deactivate" ? "Yes, deactivate" : "Yes, confirm"}
                </button>
                <button
                  disabled={busy}
                  onClick={() => setConfirm(null)}
                  className={`${actionBtn} flex-1`}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {error && <p className="text-xs text-red-700 dark:text-red-300 mt-2">{error}</p>}
        </div>
      )}
    </div>
  );
}
