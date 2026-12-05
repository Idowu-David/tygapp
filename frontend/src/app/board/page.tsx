// src/app/board/page.tsx
"use client";

import { useState } from "react";
import { AppNav } from "@/components/AppNav";

// TODO: replace with real calls once these endpoints exist:
//   GET /leaderboard?period=week
//   GET /leaderboard?period=all
// Consider live updates later via the leaderboard:update socket event.

type Period = "week" | "all";

type Row = { name: string; points: number; me?: boolean };

const DATA: Record<Period, Row[]> = {
  week: [
    { name: "Ada", points: 11 },
    { name: "Chinedu", points: 10 },
    { name: "Grace", points: 9 },
    { name: "Tobi (you)", points: 8, me: true },
    { name: "Daniel", points: 6 },
    { name: "Zainab", points: 5 },
    { name: "Emeka", points: 3 },
  ],
  all: [
    { name: "Ada", points: 61 },
    { name: "Chinedu", points: 58 },
    { name: "Grace", points: 49 },
    { name: "Tobi (you)", points: 46, me: true },
    { name: "Daniel", points: 40 },
    { name: "Zainab", points: 33 },
    { name: "Emeka", points: 21 },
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

export default function BoardPage() {
  const [period, setPeriod] = useState<Period>("week");
  const rows = [...DATA[period]].sort((a, b) => b.points - a.points);
  const [first, second, third, ...rest] = rows;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white">
          Leaderboard
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Updated live as reviews come in
        </p>

        {/* tabs */}
        <div className="flex gap-1 mt-4 p-1 rounded-xl bg-slate-200 dark:bg-slate-800">
          {(["week", "all"] as Period[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`flex-1 rounded-lg py-2 text-xs font-bold
                ${
                  period === p
                    ? "bg-white dark:bg-slate-900 text-indigo-950 dark:text-white shadow"
                    : "text-slate-500 dark:text-slate-400"
                }`}
            >
              {p === "week" ? "This week" : "All time"}
            </button>
          ))}
        </div>

        {/* podium */}
        {first && second && third && (
          <div className="flex items-end justify-center gap-2 mt-6">
            <PodiumSpot row={second} place={2} height="h-16" />
            <PodiumSpot row={first} place={1} height="h-24" gold />
            <PodiumSpot row={third} place={3} height="h-12" />
          </div>
        )}

        {/* full ranked list */}
        <ul className="mt-6 space-y-2">
          {rows.map((row, i) => (
            <li
              key={row.name}
              className={`flex items-center gap-3 rounded-xl border px-3 py-2.5
                ${
                  row.me
                    ? "border-amber-400 bg-amber-50 dark:bg-amber-950/30"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                }`}
            >
              <span className="w-5 text-center text-sm font-bold text-slate-400">
                {i + 1}
              </span>
              <span
                className="w-9 h-9 rounded-full flex items-center justify-center text-white font-bold text-sm flex-none"
                style={{ backgroundColor: colorFor(row.name) }}
              >
                {row.name[0]}
              </span>
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {row.name}
              </span>
              <span className="ml-auto font-heading font-bold text-sm text-slate-900 dark:text-white">
                {row.points} pts
              </span>
            </li>
          ))}
        </ul>
      </div>

      <AppNav />
    </div>
  );
}

function PodiumSpot({
  row,
  place,
  height,
  gold,
}: {
  row: Row;
  place: number;
  height: string;
  gold?: boolean;
}) {
  return (
    <div className="flex-1 text-center">
      <span
        className="w-10 h-10 mx-auto rounded-full flex items-center justify-center text-white font-bold text-sm mb-1"
        style={{ backgroundColor: colorFor(row.name) }}
      >
        {row.name[0]}
      </span>
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
        {row.name.split(" ")[0]}
      </p>
      <div
        className={`mt-1 rounded-t-xl flex items-start justify-center pt-2 font-heading font-extrabold ${height}
          ${gold ? "bg-amber-400 text-amber-950" : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200"}`}
      >
        {place}
      </div>
    </div>
  );
}
