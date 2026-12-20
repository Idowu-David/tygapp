// src/components/AppNav.tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  House,
  MessageCircle,
  NotebookPen,
  Trophy,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useUser } from "@/context/UserContext";
import { NotificationBell } from "@/components/NotificationBell";

const TABS: { href: string; label: string; Icon: LucideIcon }[] = [
  { href: "/home", label: "Home", Icon: House },
  { href: "/review", label: "Review", Icon: NotebookPen },
  { href: "/board", label: "Board", Icon: Trophy },
  { href: "/chat", label: "Chat", Icon: MessageCircle },
  { href: "/profile", label: "Profile", Icon: UserRound },
];

// The active tab shows two cues: amber icon + label, and a soft pill behind
// the icon. To try colour only, set this to false.
const ACTIVE_PILL = true;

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
          {tabs.map(({ href, label, Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex-1 flex flex-col items-center gap-1 pt-2 pb-2.5 text-[11px] font-semibold transition-colors
                  ${active ? "text-amber-500" : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"}`}
              >
                <span
                  className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors ${
                    active && ACTIVE_PILL ? "bg-amber-100 dark:bg-amber-500/15" : ""
                  }`}
                >
                  <Icon
                    size={22}
                    strokeWidth={active ? 2.25 : 1.75}
                    aria-hidden="true"
                  />
                </span>
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
