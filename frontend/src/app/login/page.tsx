// src/app/login/page.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiRequest, ApiError } from "@/lib/apiClient";
import { useUser } from "@/context/UserContext";

export default function LoginPage() {
  const router = useRouter();
  const { setUser } = useUser();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await apiRequest<{
        id: string;
        firstName: string;
        lastName: string;
        email: string;
        role: string;
      }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });

      // This is the step that was missing: the cookie gets set by the
      // backend, but nothing tells UserContext about it unless we do this
      // ourselves. Without it, /home still sees user === null (left over
      // from the /me check that ran before you logged in) and bounces you
      // straight back here.
      setUser(result);

      router.push("/home");
    } catch (err) {
      if (err instanceof ApiError) {
        if (
          err.code === "UNAUTHENTICATED" ||
          err.code === "INVALID_CREDENTIALS"
        ) {
          setError("Incorrect email or password.");
        } else if (err.code === "RATE_LIMITED") {
          setError("Too many attempts. Please wait a moment and try again.");
        } else {
          setError(err.message || "Something went wrong. Please try again.");
        }
      } else {
        setError("Could not reach the server. Check your connection.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 transition-colors">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-indigo-900 dark:bg-indigo-700 glow-halo flex items-center justify-center text-3xl">
            📖
          </div>
          <h1 className="font-heading text-2xl font-bold text-indigo-950 dark:text-indigo-100">
            Welcome back
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Log in to continue your streak
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border-2 border-slate-200 dark:border-slate-700
                         bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100
                         px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border-2 border-slate-200 dark:border-slate-700
                         bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100
                         px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <div className="text-right mt-1.5">
              <Link
                href="/forgot-password"
                className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 underline"
              >
                Forgot password?
              </Link>
            </div>
          </div>

          {error && (
            <p
              className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50
                           border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="font-heading w-full rounded-xl bg-amber-400 dark:bg-amber-500 text-white font-bold py-3 text-sm disabled:opacity-50"
          >
            {loading ? "Logging in…" : "Log in"}
          </button>
        </form>

        <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-6">
          New here?{" "}
          <a
            href="/join"
            className="font-semibold text-indigo-700 dark:text-indigo-400 underline"
          >
            Create an account
          </a>
        </p>
      </div>
    </div>
  );
}
