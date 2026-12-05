// src/context/UserContext.tsx
"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { apiRequest, ApiError } from "@/lib/apiClient";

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

type UserContextValue = {
  user: CurrentUser | null;
  loading: boolean; // true while we're checking if a session already exists
  setUser: (user: CurrentUser | null) => void;
  logout: () => Promise<void>;
};

const UserContext = createContext<UserContextValue | undefined>(undefined);

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);

  // On first load (or a full page refresh), ask the backend "who am I?"
  // using the httpOnly cookie register/login now set. If there's no valid
  // session, this fails quietly and the user just stays logged out — that's
  // expected, not a bug.
  useEffect(() => {
    apiRequest<CurrentUser>("/auth/me")
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function logout() {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch (err) {
      if (err instanceof ApiError)
        console.warn("Logout request failed:", err.message);
    }
    setUser(null);
  }

  return (
    <UserContext.Provider value={{ user, loading, setUser, logout }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser() must be used inside a <UserProvider>");
  return ctx;
}
