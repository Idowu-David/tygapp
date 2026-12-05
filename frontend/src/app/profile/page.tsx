// src/app/profile/page.tsx
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";

// Real: user.firstName/lastName/email/role come from GET /me via useUser().
// Still mock, because the backend doesn't have these yet:
//   GET /me/stats      -> totalPoints, weeklyStreak, rank, team
//   GET /me/badges     -> earned badges
const MOCK = {
  team: "Team Gold",
  teamColor: "#F2B53A",
  streak: 3,
  points: 46,
  rank: 4,
  badges: [
    { icon: "🔥", label: "3-week streak", earned: true },
    { icon: "📖", label: "First chapter", earned: true },
    { icon: "⭐", label: "Perfect score", earned: true },
    { icon: "🏆", label: "Top 3 finish", earned: false },
    { icon: "💬", label: "Team player", earned: false },
    { icon: "🎯", label: "10 chapters", earned: false },
  ],
};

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
  const { user, loading, logout } = useUser();

  // Redirects belong in an effect, not in render — calling router.replace()
  // directly in the render body triggers React's "Cannot update a component
  // while rendering" warning.
  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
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
            <span className="inline-block mt-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 capitalize">
              {user.role}
            </span>
          </div>
        </div>

        {/* stats */}
        <div className="grid grid-cols-3 gap-2 mt-3">
          <StatCard label="Streak" value={`${MOCK.streak}🔥`} />
          <StatCard label="Points" value={`${MOCK.points}`} />
          <StatCard label="Rank" value={`#${MOCK.rank}`} />
        </div>

        {/* team */}
        <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex items-center gap-3">
          <span
            className="w-9 h-9 rounded-full flex-none"
            style={{ backgroundColor: MOCK.teamColor }}
          />
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              My team
            </p>
            <p className="font-heading font-bold text-indigo-950 dark:text-white">
              {MOCK.team}
            </p>
          </div>
        </div>

        {/* badges */}
        <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="font-heading font-bold text-indigo-950 dark:text-white mb-3">
            Badges
          </h2>
          <div className="grid grid-cols-3 gap-3">
            {MOCK.badges.map((b) => (
              <div
                key={b.label}
                className={`flex flex-col items-center text-center gap-1 ${!b.earned ? "opacity-30" : ""}`}
              >
                <span className="text-2xl">{b.icon}</span>
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 leading-tight">
                  {b.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* account actions */}
        <div className="mt-4 space-y-2">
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

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3 text-center">
      <p className="font-heading text-lg font-extrabold text-indigo-950 dark:text-white">
        {value}
      </p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
        {label}
      </p>
    </div>
  );
}
