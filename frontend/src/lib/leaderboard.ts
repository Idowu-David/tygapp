// src/lib/leaderboard.ts
"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/apiClient";
import { useLiveRefresh } from "@/lib/socket";

export type Period = "week" | "all";

export type LeaderboardRow = {
  rank: number;
  userId: string;
  displayName: string;
  points: number;
  isMe: boolean;
};

export type Leaderboard = {
  period: Period;
  weekKey: string | null;
  rows: LeaderboardRow[];
  me: { rank: number; points: number } | null;
};

export function fetchLeaderboard(period: Period) {
  return apiRequest<Leaderboard>(`/leaderboard?period=${period}`);
}

// The caller's all-time rank, for the chip on Home and Profile.
// null while loading or if it couldn't be fetched (the chip just hides).
// Pass a changing `refreshKey` (e.g. total points) to refetch.
export function useMyRank(enabled: boolean, refreshKey?: unknown) {
  const [rank, setRank] = useState<number | null>(null);
  // Anyone in the club earning points can move your rank.
  const [tick, setTick] = useState(0);
  useLiveRefresh(["leaderboard:changed"], () => setTick((t) => t + 1), enabled);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetchLeaderboard("all")
      .then((board) => {
        if (!cancelled) setRank(board.me?.rank ?? null);
      })
      .catch(() => {
        if (!cancelled) setRank(null);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, refreshKey, tick]);

  return rank;
}
