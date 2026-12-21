// src/context/UserContext.tsx
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { apiRequest, ApiError } from "@/lib/apiClient";
import { closeSocket, useLiveRefresh } from "@/lib/socket";
import { disablePush, setAppBadge } from "@/lib/push";

// Matches what /auth/register, /auth/login, and /auth/me all return now.
// Add fields here as your backend starts returning more (clubId, teamId,
// etc.) — keep this type in sync with the real response.
export type CurrentUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
};

// The UserStat document /auth/me returns alongside the user.
export type UserStats = {
  totalPoints: number;
  weeklyStreak: number;
  bestStreak: number;
  chaptersSubmitted: number;
  lastSubmission: string | null;
};

type MeResponse = { user: CurrentUser; stats: UserStats };

type UserContextValue = {
  user: CurrentUser | null;
  stats: UserStats | null; // null until /auth/me has answered
  loading: boolean; // true while we're checking if a session already exists
  setUser: (user: CurrentUser | null) => void;
  refreshStats: () => Promise<void>;
  logout: () => Promise<void>;
};

const UserContext = createContext<UserContextValue | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [loading, setLoading] = useState(true);

  // On first load (or a full page refresh), ask the backend "who am I?"
  // using the httpOnly cookie register/login set. If there's no valid
  // session, this fails quietly and the user just stays logged out — that's
  // expected, not a bug.
  useEffect(() => {
    apiRequest<MeResponse>("/auth/me")
      .then((data) => {
        setUser(data.user);
        setStats(data.stats);
      })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const data = await apiRequest<MeResponse>("/auth/me");
      setStats(data.stats);
    } catch (err) {
      if (err instanceof ApiError)
        console.warn("Could not load stats:", err.message);
    }
  }, []);

  // The server says this user's points changed (a review was scored, a
  // leader starred or removed a takeaway): update the numbers everywhere.
  useLiveRefresh(["stats:changed"], refreshStats, !!user);

  // Login and register call setUser with only the user (their responses
  // don't include stats), so fetch the stats at that moment.
  const setUserAndLoadStats = useCallback(
    (next: CurrentUser | null) => {
      setUser(next);
      setStats(null);
      if (next) refreshStats();
    },
    [refreshStats],
  );

  async function logout() {
    // Before the session ends (the server needs it to forget this device):
    // the next person to sign in here mustn't get this member's pushes.
    await disablePush().catch(() => {});
    setAppBadge(0);
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch (err) {
      if (err instanceof ApiError)
        console.warn("Logout request failed:", err.message);
    }
    closeSocket();
    setUser(null);
    setStats(null);
  }

  return (
    <UserContext.Provider
      value={{
        user,
        stats,
        loading,
        setUser: setUserAndLoadStats,
        refreshStats,
        logout,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser() must be used inside a <UserProvider>");
  return ctx;
}
