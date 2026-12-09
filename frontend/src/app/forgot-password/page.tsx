// src/app/forgot-password/page.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { apiRequest, ApiError } from "@/lib/apiClient";

// POST /auth/forgot-password { email }
// The server answers the same way whether or not the email has an account,
// so this page always shows the same "check your email" message.

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setSentTo(email.trim());
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message || "Something went wrong. Please try again."
          : "Could not reach the server. Check your connection.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 transition-colors">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-indigo-900 dark:bg-indigo-700 flex items-center justify-center text-3xl">
            {sentTo ? "📬" : "🔑"}
          </div>
          <h1 className="font-heading text-2xl font-bold text-indigo-950 dark:text-indigo-100">
            {sentTo ? "Check your email" : "Forgot your password?"}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {sentTo
              ? "If that email belongs to a club account, a reset link is on its way."
              : "Enter your email and we'll send you a link to choose a new one."}
          </p>
        </div>

        {sentTo ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-600 dark:text-slate-300 space-y-2">
              <p>
                We sent it to{" "}
                <span className="font-semibold text-slate-900 dark:text-white break-all">
                  {sentTo}
                </span>
                .
              </p>
              <p>The link works for 30 minutes. Check your spam folder if it doesn&apos;t arrive in a few minutes.</p>
            </div>
            <button
              onClick={() => {
                setSentTo(null);
                setError(null);
              }}
              className="font-heading w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-3 text-sm"
            >
              Use a different email
            </button>
          </div>
        ) : (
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
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border-2 border-slate-200 dark:border-slate-700
                           bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100
                           px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {error && (
              <p className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="font-heading w-full rounded-xl bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold py-3 text-sm disabled:opacity-50"
            >
              {loading ? "Sending…" : "Send reset link"}
            </button>
          </form>
        )}

        <p className="text-center text-sm text-slate-500 dark:text-slate-400 mt-6">
          Remembered it?{" "}
          <Link
            href="/login"
            className="font-semibold text-indigo-700 dark:text-indigo-400 underline"
          >
            Log in
          </Link>
        </p>
      </div>
    </div>
  );
}
