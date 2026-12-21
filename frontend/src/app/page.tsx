// src/app/page.tsx
import Image from "next/image";
import Link from "next/link";

export default function WelcomePage() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-10 transition-colors">
      <div className="w-full max-w-sm text-center">
        {/* Light mode: the cream logo would blend into the cream page, so the
            cut-out mark sits on a warm peach tile instead. Dark mode keeps
            the original cream tile, which stands out on black. */}
        <div className="dark:hidden w-24 h-24 mx-auto mb-6 rounded-3xl bg-linear-to-br from-[#fde4d6] to-[#f4b393] ring-1 ring-[#dc7242]/25 shadow-lg shadow-[#dc4922]/20">
          <Image
            src="/logo-mark.png"
            alt="TYG logo"
            width={96}
            height={96}
            priority
            className="w-24 h-24"
          />
        </div>
        <Image
          src="/logo.png"
          alt="TYG logo"
          width={96}
          height={96}
          priority
          className="hidden dark:block w-24 h-24 mx-auto mb-6 rounded-3xl shadow-lg"
        />

        <h1 className="font-heading text-3xl font-extrabold text-indigo-950 dark:text-white">
          Youth Reading Club
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 mb-8">
          Read together, share what you learn, grow in faith.
        </p>

        <div className="space-y-3">
          <Link
            href="/join"
            className="font-heading block w-full rounded-2xl bg-amber-400 dark:bg-amber-500 text-white font-bold py-3.5 text-sm"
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

        {/* <p className="text-sm text-slate-500 dark:text-slate-400 mt-6">
          Youth leader?{" "}
          <Link
            href="/admin"
            className="font-semibold text-indigo-700 dark:text-indigo-300 underline"
          >
            Open leader dashboard (demo)
          </Link>
        </p> */}
      </div>
    </div>
  );
}
