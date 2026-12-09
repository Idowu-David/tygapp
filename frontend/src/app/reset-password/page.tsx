// src/app/reset-password/page.tsx
"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiRequest, ApiError } from "@/lib/apiClient";

// Opened from the emailed link: /reset-password?token=...
// PATCH /auth/reset-password { token, password }
// Success signs the account out of every other session (passwordChangedAt),
// so this page sends the user to log in afresh.
//
// useSearchParams must sit under a <Suspense> boundary, or the production
// build fails for this statically rendered route (see Next docs:
// api-reference/functions/use-search-params).

const MIN_PASSWORD = 8;

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<Shell icon="🔑" title="Choose a new password" />}>
      <ResetForm />
    </Suspense>
  );
}

function Shell({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: string;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 transition-colors">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-indigo-900 dark:bg-indigo-700 flex items-center justify-center text-3xl">
            {icon}
          </div>
          <h1 className="font-heading text-2xl font-bold text-indigo-950 dark:text-indigo-100">
            {title}
          </h1>
          {subtitle && (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{subtitle}</p>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none";
const primaryBtn =
  "font-heading block text-center w-full rounded-xl bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold py-3 text-sm disabled:opacity-50";

function ResetForm() {
  const token = useSearchParams().get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [done, setDone] = useState(false);

  if (!token || expired) {
    return (
      <Shell
        icon="⌛"
        title="This link doesn't work"
        subtitle="Reset links expire after 30 minutes and can only be used once."
      >
        <Link href="/forgot-password" className={primaryBtn}>
          Send a new link
        </Link>
      </Shell>
    );
  }

  if (done) {
    return (
      <Shell
        icon="✅"
        title="Password updated"
        subtitle="You've been signed out everywhere else. Log in with your new password."
      >
        <Link href="/login" className={primaryBtn}>
          Log in
        </Link>
      </Shell>
    );
  }

  const tooShort = password.length > 0 && password.length < MIN_PASSWORD;
  const mismatch = confirm.length > 0 && confirm !== password;
  const ready = password.length >= MIN_PASSWORD && confirm === password;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setError(null);
    setLoading(true);
    try {
      await apiRequest("/auth/reset-password", {
        method: "PATCH",
        body: JSON.stringify({ token, password }),
      });
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "INVALID_TOKEN") {
        setExpired(true);
      } else {
        setError(
          err instanceof ApiError
            ? err.message || "Something went wrong. Please try again."
            : "Could not reach the server. Check your connection.",
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <Shell
      icon="🔑"
      title="Choose a new password"
      subtitle={`At least ${MIN_PASSWORD} characters.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="password"
            className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"
          >
            New password
          </label>
          <input
            id="password"
            type={show ? "text" : "password"}
            required
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
          {tooShort && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
              {MIN_PASSWORD - password.length} more character
              {MIN_PASSWORD - password.length === 1 ? "" : "s"} needed.
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="confirm"
            className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1"
          >
            Type it again
          </label>
          <input
            id="confirm"
            type={show ? "text" : "password"}
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={inputClass}
          />
          {mismatch && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
              The passwords don&apos;t match.
            </p>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <input
            type="checkbox"
            checked={show}
            onChange={(e) => setShow(e.target.checked)}
            className="h-4 w-4 accent-indigo-700"
          />
          Show passwords
        </label>

        {error && (
          <p className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <button type="submit" disabled={!ready || loading} className={primaryBtn}>
          {loading ? "Saving…" : "Set new password"}
        </button>
      </form>
    </Shell>
  );
}
