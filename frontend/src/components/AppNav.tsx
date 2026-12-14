// src/components/AppNav.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUser } from "@/context/UserContext";
import { NotificationBell } from "@/components/NotificationBell";

const TABS = [
  { href: "/home", label: "Home", icon: "🏠" },
  { href: "/review", label: "Review", icon: "📝" },
  { href: "/board", label: "Board", icon: "🏆" },
  { href: "/chat", label: "Chat", icon: "💬" },
  { href: "/profile", label: "Profile", icon: "👤" },
];

export function AppNav() {
  const pathname = usePathname();
  const { user } = useUser();
  // Admins run the club rather than read in it: no Review tab.
  const tabs =
    user?.role === "admin" ? TABS.filter((t) => t.href !== "/review") : TABS;

  return (
    <>
    {user && <NotificationBell />}
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
      <div className="max-w-sm mx-auto flex">
        {tabs.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex-1 flex flex-col items-center gap-0.5 py-2.5 text-xs font-semibold
                ${active ? "text-amber-500" : "text-slate-400 dark:text-slate-500"}`}
            >
              <span className="text-xl">{tab.icon}</span>
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
    </>
  );
}
