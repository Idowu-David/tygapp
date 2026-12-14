// src/app/admin/teams/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";

// Team grouping (admin only).
//   GET   /teams                    -> { teams: [{..., members}], unassigned }
//   PUT   /teams/members/:userId    -> { teamId | null }  (add, move, remove)
//   PATCH /teams/:id                -> { name?, color? }
// Two ways in, same data:
//   - Teams: open a team to see who's in it, remove someone, or rename it.
//   - Members: everyone in one list; tap a team's dot to put them in it.
// Each change notifies the member (and their new teammates) server-side.

type Member = {
  id: string;
  firstName: string;
  lastName: string;
  role: "user" | "leader";
  status: "active" | "muted";
  totalPoints: number;
};

type ApiTeam = {
  id: string;
  name: string;
  color: string;
  points: number;
  members: Member[];
};

type Team = { id: string; name: string; color: string };
type Row = Member & { teamId: string | null };

function errorText(err: unknown) {
  return err instanceof ApiError
    ? err.message
    : "Could not reach the server. Check your connection.";
}

const card =
  "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800";

export default function TeamsPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const isAdmin = user?.role === "admin";

  const [teams, setTeams] = useState<Team[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);

  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    else if (!isAdmin) router.replace("/home");
  }, [userLoading, user, isAdmin, router]);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    apiRequest<{ teams: ApiTeam[]; unassigned: Member[] }>("/teams")
      .then((data) => {
        if (cancelled) return;
        setTeams(data.teams.map(({ id, name, color }) => ({ id, name, color })));
        setRows([
          ...data.teams.flatMap((t) => t.members.map((m) => ({ ...m, teamId: t.id }))),
          ...data.unassigned.map((m) => ({ ...m, teamId: null })),
        ]);
      })
      .catch((err) => !cancelled && setLoadError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  // Optimistic: move them straight away, put them back if the server says no.
  async function assign(member: Row, teamId: string | null) {
    if (member.teamId === teamId || busyId) return;
    const before = member.teamId;
    setActionError(null);
    setBusyId(member.id);
    setRows((prev) => prev.map((r) => (r.id === member.id ? { ...r, teamId } : r)));
    try {
      await apiRequest(`/teams/members/${member.id}`, {
        method: "PUT",
        body: JSON.stringify({ teamId }),
      });
    } catch (err) {
      setRows((prev) =>
        prev.map((r) => (r.id === member.id ? { ...r, teamId: before } : r)),
      );
      setActionError(`${member.firstName}: ${errorText(err)}`);
    } finally {
      setBusyId(null);
    }
  }

  if (userLoading || !user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  const unassignedCount = rows.filter((r) => !r.teamId).length;
  const q = query.trim().toLowerCase();
  const shown = rows
    .filter((r) => !onlyUnassigned || !r.teamId)
    .filter((r) => !q || `${r.firstName} ${r.lastName}`.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        // Unassigned first: they're the ones that need doing.
        Number(!!a.teamId) - Number(!!b.teamId) ||
        a.firstName.localeCompare(b.firstName) ||
        a.lastName.localeCompare(b.lastName),
    );
  const teamById = new Map((teams ?? []).map((t) => [t.id, t]));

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
          Team grouping
        </h1>
        {teams && (
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {teams.length} teams · {rows.length - unassignedCount} in a team
            {unassignedCount > 0 && (
              <span className="text-amber-700 dark:text-amber-300">
                {" "}
                · {unassignedCount} not yet
              </span>
            )}
          </p>
        )}

        {loadError && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {loadError}
          </p>
        )}
        {!teams && !loadError && (
          <p className="mt-6 text-sm text-center text-slate-400">Loading…</p>
        )}

        {actionError && (
          <p className="mt-4 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {actionError}
          </p>
        )}

        {teams && (
          <>
            {/* Teams */}
            <h2 className="font-heading text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-6">
              Teams
            </h2>
            <div className="space-y-2 mt-2">
              {teams.map((t) => (
                <TeamCard
                  key={t.id}
                  team={t}
                  members={rows.filter((r) => r.teamId === t.id)}
                  open={openTeam === t.id}
                  busyId={busyId}
                  onToggle={() => setOpenTeam(openTeam === t.id ? null : t.id)}
                  onRemove={(m) => assign(m, null)}
                  onRenamed={(next) =>
                    setTeams((prev) =>
                      (prev ?? []).map((x) => (x.id === next.id ? next : x)),
                    )
                  }
                />
              ))}
            </div>

            {/* Members */}
            <h2 className="font-heading text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-8">
              Members
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Tap a colour to put someone in that team. They&apos;ll get a
              notification.
            </p>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name"
              className="mt-3 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <label className="flex items-center gap-2 mt-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={onlyUnassigned}
                onChange={(e) => setOnlyUnassigned(e.target.checked)}
              />
              Only show people without a team
            </label>

            <div className={`${card} mt-3 divide-y divide-slate-100 dark:divide-slate-800`}>
              {shown.length === 0 && (
                <p className="p-4 text-sm text-center text-slate-500 dark:text-slate-400">
                  {rows.length === 0
                    ? "No members yet. Share the join code to get people in."
                    : onlyUnassigned && !q
                      ? "Everyone is in a team. 🎉"
                      : "No one matches."}
                </p>
              )}
              {shown.map((m) => {
                const current = m.teamId ? teamById.get(m.teamId) : undefined;
                return (
                  <div key={m.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {m.firstName} {m.lastName}
                          {m.role === "leader" && (
                            <span className="ml-1.5 text-[10px] font-bold rounded-full px-1.5 py-0.5 bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                              Leader
                            </span>
                          )}
                        </span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                          {current ? current.name : "No team"} · {m.totalPoints} pts
                        </span>
                      </span>
                      <div className="flex gap-1.5 flex-none">
                        {teams.map((t) => {
                          const on = m.teamId === t.id;
                          return (
                            <button
                              key={t.id}
                              disabled={busyId !== null}
                              onClick={() => assign(m, t.id)}
                              title={on ? `In ${t.name}` : `Move to ${t.name}`}
                              aria-label={on ? `In ${t.name}` : `Put in ${t.name}`}
                              aria-pressed={on}
                              className={`w-7 h-7 rounded-full text-[11px] font-bold text-white flex items-center justify-center disabled:opacity-60 ${
                                on
                                  ? "ring-2 ring-offset-2 ring-slate-900 dark:ring-white ring-offset-white dark:ring-offset-slate-900"
                                  : "opacity-35 hover:opacity-100"
                              }`}
                              style={{ backgroundColor: t.color }}
                            >
                              {on ? "✓" : t.name[0]?.toUpperCase()}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <AppNav />
    </div>
  );
}

function TeamCard({
  team,
  members,
  open,
  busyId,
  onToggle,
  onRemove,
  onRenamed,
}: {
  team: Team;
  members: Row[];
  open: boolean;
  busyId: string | null;
  onToggle: () => void;
  onRemove: (m: Row) => void;
  onRenamed: (t: Team) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(team.name);
  const [color, setColor] = useState(team.color);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const points = members.reduce((sum, m) => sum + m.totalPoints, 0);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const next = await apiRequest<Team>(`/teams/${team.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: name.trim(), color }),
      });
      onRenamed(next);
      setEditing(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={card}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="w-full flex items-center gap-3 p-3 text-left"
      >
        <span
          className="flex-none w-9 h-9 rounded-xl"
          style={{ backgroundColor: team.color }}
        />
        <span className="min-w-0 flex-1">
          <span className="block font-heading font-bold text-indigo-950 dark:text-white truncate">
            {team.name}
          </span>
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            {members.length} member{members.length === 1 ? "" : "s"} · {points} pts
          </span>
        </span>
        <span className="flex-none text-slate-400 text-xs">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="px-3 pb-3">
          {members.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No one yet. Add people from the Members list below.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {members
                .slice()
                .sort((a, b) => a.firstName.localeCompare(b.firstName))
                .map((m) => (
                  <li key={m.id} className="flex items-center justify-between py-2">
                    <span className="text-sm text-slate-800 dark:text-slate-100">
                      {m.firstName} {m.lastName}
                      <span className="text-[11px] text-slate-400"> · {m.totalPoints} pts</span>
                    </span>
                    <button
                      disabled={busyId !== null}
                      onClick={() => onRemove(m)}
                      className="text-xs font-semibold text-red-700 dark:text-red-300 disabled:opacity-40"
                    >
                      Remove
                    </button>
                  </li>
                ))}
            </ul>
          )}

          {editing ? (
            <div className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2">
              <div className="flex gap-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={30}
                  aria-label="Team name"
                  className="flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  aria-label="Team colour"
                  className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              {error && <p className="text-xs text-red-700 dark:text-red-300">{error}</p>}
              <div className="flex gap-2">
                <button
                  disabled={saving || !name.trim()}
                  onClick={save}
                  className="font-heading flex-1 rounded-xl bg-indigo-950 dark:bg-indigo-800 text-white font-bold py-2 text-xs disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save"}
                </button>
                <button
                  disabled={saving}
                  onClick={() => {
                    setEditing(false);
                    setName(team.name);
                    setColor(team.color);
                    setError(null);
                  }}
                  className="font-heading flex-1 rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setEditing(true)}
              className="font-heading mt-3 w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 text-xs"
            >
              Rename or recolour
            </button>
          )}
        </div>
      )}
    </div>
  );
}
