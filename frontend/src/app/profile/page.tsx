// src/app/profile/page.tsx
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { useMyRank } from "@/lib/leaderboard";
import { apiRequest } from "@/lib/apiClient";
import { useLiveRefresh } from "@/lib/socket";
import { NotificationSettings } from "@/components/PushSettings";

// Real: user and stats both come from GET /auth/me via useUser().
// Team: GET /teams/mine (an admin puts members in teams; null until then).
// Not shown yet, because the backend has nothing to back them:
//   - earned badges: there's no badge model, so every badge shows locked

type MyTeam = {
  id: string;
  name: string;
  color: string;
  points: number;
  members: {
    id: string;
    firstName: string;
    lastName: string;
    role: string;
    totalPoints: number;
    isMe: boolean;
  }[];
};
const BADGES = [
  { icon: "🔥", label: "3-week streak" },
  { icon: "📖", label: "First chapter" },
  { icon: "⭐", label: "Perfect score" },
  { icon: "🏆", label: "Top 3 finish" },
  { icon: "💬", label: "Team player" },
  { icon: "🎯", label: "10 chapters" },
];

const COLORS = [
  "#2E7DD7",
  "#E8604C",
  "#8B5CC8",
  "#2E9E6B",
  "#D98A1F",
  "#C4477E",
];
function colorFor(name: string) {
  return COLORS[name.charCodeAt(0) % COLORS.length];
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, stats, loading, logout } = useUser();
  const rank = useMyRank(!!user, stats?.totalPoints);
  // undefined = loading, null = not in a team
  const [team, setTeam] = useState<MyTeam | null | undefined>(undefined);
  const isAdmin = user?.role === "admin";

  // Team membership and team points change live.
  const [teamTick, setTeamTick] = useState(0);
  useLiveRefresh(
    ["teams:changed", "leaderboard:changed"],
    () => setTeamTick((t) => t + 1),
    !!user && !isAdmin,
  );

  useEffect(() => {
    if (!user || isAdmin) return;
    let cancelled = false;
    apiRequest<MyTeam | null>("/teams/mine")
      .then((t) => !cancelled && setTeam(t))
      .catch(() => !cancelled && setTeam(null));
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, teamTick]);

  // Redirects belong in an effect, not in render — calling router.replace()
  // directly in the render body triggers React's "Cannot update a component
  // while rendering" warning.
  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  const initials =
    `${user.firstName[0] ?? ""}${user.lastName[0] ?? ""}`.toUpperCase();

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        {/* header card */}
        <div className="rounded-2xl bg-indigo-950 dark:bg-indigo-900 text-white p-5 flex items-center gap-4">
          <span
            className="w-16 h-16 rounded-full flex items-center justify-center text-xl font-heading font-extrabold text-white flex-none"
            style={{ backgroundColor: colorFor(user.firstName) }}
          >
            {initials}
          </span>
          <div className="min-w-0">
            <h1 className="font-heading text-lg font-extrabold truncate">
              {user.firstName} {user.lastName}
            </h1>
            <p className="text-xs text-indigo-200 truncate">{user.email}</p>
            <span className="inline-block mt-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-400 text-white capitalize">
              {user.role}
            </span>
          </div>
        </div>

        {/* stats */}
        <div className="grid grid-cols-3 gap-2 mt-3">
          <StatCard
            label="Streak"
            glow="glow-text-accent"
            value={stats ? `${stats.weeklyStreak}🔥` : "–"}
          />
          <StatCard
            label="Points"
            glow="glow-text-primary"
            value={stats ? `${stats.totalPoints}` : "–"}
          />
          <StatCard label="Rank" value={rank !== null ? `#${rank}` : "–"} />
        </div>

        {/* team (admins run the club and aren't in a team) */}
        {!isAdmin && team !== undefined && <TeamCard team={team} />}

        {/* badges */}
        <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="font-heading font-bold text-indigo-950 dark:text-white mb-1">
            Badges
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
            Badges unlock as you read. Coming soon.
          </p>
          <div className="grid grid-cols-3 gap-3">
            {BADGES.map((b) => (
              <div
                key={b.label}
                className="flex flex-col items-center text-center gap-1 opacity-30"
              >
                <span className="text-2xl">{b.icon}</span>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 leading-tight">
                  {b.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <NotificationSettings />

        {/* account actions */}
        <div className="mt-4 space-y-2">
          {/* Leader tools. Hiding this is convenience only; the API enforces roles. */}
          {(user.role === "leader" || user.role === "admin") && (
            <Link
              href="/admin"
              className="font-heading block text-center w-full rounded-xl bg-indigo-950 dark:bg-indigo-800 text-white font-bold py-3 text-sm"
            >
              Leader tools
            </Link>
          )}
          <button
            onClick={handleLogout}
            className="font-heading w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-3 text-sm"
          >
            Log out
          </button>
        </div>
      </div>

      <AppNav />
    </div>
  );
}

function StatCard({
  label,
  value,
  glow = "",
}: {
  label: string;
  value: string;
  glow?: string;
}) {
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 text-center">
      <p
        className={`font-heading text-lg font-extrabold text-indigo-950 dark:text-white ${glow}`}
      >
        {value}
      </p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
        {label}
      </p>
    </div>
  );
}

function TeamCard({ team }: { team: MyTeam | null }) {
  if (!team) {
    return (
      <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
        <h2 className="font-heading font-bold text-indigo-950 dark:text-white">
          My team
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          You&apos;re not in a team yet. An admin will add you soon, and
          you&apos;ll get a notification when they do.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div
        className="px-4 py-3 text-white flex items-center justify-between"
        style={{ backgroundColor: team.color }}
      >
        <div>
          <p className="text-[11px] opacity-90">My team</p>
          <h2 className="font-heading text-lg font-extrabold">{team.name}</h2>
        </div>
        <div className="text-right">
          <p className="font-heading text-lg font-extrabold">{team.points}</p>
          <p className="text-[11px] opacity-90">team pts</p>
        </div>
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {team.members
          .slice()
          .sort((a, b) => b.totalPoints - a.totalPoints)
          .map((m) => (
            <li
              key={m.id}
              className={`flex items-center justify-between px-4 py-2 text-sm ${
                m.isMe ? "bg-amber-50 dark:bg-amber-950/30" : ""
              }`}
            >
              <span className="text-slate-800 dark:text-slate-100">
                {m.firstName} {m.lastName[0] ? `${m.lastName[0]}.` : ""}
                {m.isMe && <span className="text-slate-400"> (you)</span>}
                {m.role === "leader" && (
                  <span className="ml-1.5 text-[10px] font-bold rounded-full px-1.5 py-0.5 bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                    Leader
                  </span>
                )}
              </span>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {m.totalPoints} pts
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}
