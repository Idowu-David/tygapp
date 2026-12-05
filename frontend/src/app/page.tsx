// src/app/page.tsx
import Link from "next/link";

export default function WelcomePage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-10 transition-colors">
      <div className="w-full max-w-sm text-center">
        <div className="w-20 h-20 mx-auto mb-6 rounded-3xl bg-indigo-900 dark:bg-indigo-800 flex items-center justify-center text-4xl">
          📖
        </div>

        <h1 className="font-heading text-3xl font-extrabold text-indigo-950 dark:text-white">
          Youth Reading Club
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 mb-8">
          Read together, share what you learn, grow in faith.
        </p>

        <div className="space-y-3">
          <Link
            href="/join"
            className="font-heading block w-full rounded-2xl bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold py-3.5 text-sm"
          >
            Join the club
          </Link>

          <Link
            href="/login"
            className="font-heading block w-full rounded-2xl bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-bold py-3.5 text-sm"
          >
            I already have an account
          </Link>
        </div>

        <p className="text-sm text-slate-500 dark:text-slate-400 mt-6">
          Youth leader?{" "}
          <Link
            href="/admin"
            className="font-semibold text-indigo-700 dark:text-indigo-300 underline"
          >
            Open leader dashboard (demo)
          </Link>
        </p>
      </div>
    </div>
  );
}
