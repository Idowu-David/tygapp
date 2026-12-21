// src/components/PushSettings.tsx
"use client";

import { useEffect, useState } from "react";
import { BellRing, Share, SquarePlus, X } from "lucide-react";
import {
  disablePush,
  enablePush,
  getPushState,
  PushState,
  setSoundOn,
  soundOn,
} from "@/lib/push";

// Turning phone notifications on and off. Two places use this:
//   - NotificationSettings: the card on the profile page (both switches).
//   - EnablePushPrompt: a one-time nudge after someone submits a review,
//     the moment a "review due" reminder clearly matters to them.

function usePushState() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getPushState().then(setState).catch(() => setState("unsupported"));
  }, []);

  async function turnOn() {
    setBusy(true);
    setError("");
    try {
      setState(await enablePush());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't turn notifications on.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setError("");
    await disablePush().catch(() => {});
    setState("off");
    setBusy(false);
  }

  return { state, busy, error, turnOn, turnOff };
}

function Switch({
  on,
  disabled,
  onChange,
  label,
}: {
  on: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-50 ${
        on ? "bg-amber-400" : "bg-slate-300 dark:bg-slate-700"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          on ? "translate-x-5" : ""
        }`}
      />
    </button>
  );
}

function InstallSteps() {
  return (
    <ol className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
      <li className="flex items-center gap-1.5">
        1. Tap <Share size={14} className="inline text-indigo-500" aria-label="Share" /> Share in
        Safari
      </li>
      <li className="flex items-center gap-1.5">
        2. Choose <SquarePlus size={14} className="inline" aria-hidden /> Add to Home Screen
      </li>
      <li>3. Open TYG from your home screen and turn notifications on there</li>
    </ol>
  );
}

function PushHint({ state }: { state: PushState }) {
  if (state === "needs-install") {
    return (
      <div className="mt-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          On iPhone, notifications work once TYG is on your home screen:
        </p>
        <InstallSteps />
      </div>
    );
  }
  if (state === "blocked") {
    return (
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Notifications are blocked for TYG. Allow them in your browser or phone settings, then
        come back here.
      </p>
    );
  }
  if (state === "unsupported") {
    return (
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        This browser can&apos;t show phone notifications. Try Chrome, or Safari on iPhone.
      </p>
    );
  }
  return null;
}

export function NotificationSettings() {
  const { state, busy, error, turnOn, turnOff } = usePushState();
  const [sound, setSound] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setSound(soundOn()), 0);
    return () => clearTimeout(t);
  }, []);

  const canToggle = state === "on" || state === "off";

  return (
    <div className="mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
      <h2 className="font-heading font-bold text-indigo-950 dark:text-white mb-3">
        Notifications
      </h2>

      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Phone notifications
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            New weeks, review reminders, stars and leaderboard news, even when TYG is closed.
          </p>
        </div>
        <Switch
          label="Phone notifications"
          on={state === "on"}
          disabled={!canToggle || busy}
          onChange={(next) => (next ? turnOn() : turnOff())}
        />
      </div>
      {state && <PushHint state={state} />}
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}

      <div className="flex items-start justify-between gap-3 mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Sound in the app
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            A short chime when something new arrives while TYG is open.
          </p>
        </div>
        <Switch
          label="Sound in the app"
          on={sound}
          onChange={(next) => {
            setSoundOn(next);
            setSound(next);
          }}
        />
      </div>
    </div>
  );
}

const PROMPT_DISMISSED = "tyg:push-prompt-dismissed";

export function EnablePushPrompt() {
  const { state, busy, error, turnOn } = usePushState();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setDismissed(localStorage.getItem(PROMPT_DISMISSED) === "1"), 0);
    return () => clearTimeout(t);
  }, []);

  // Only worth showing when they can actually act on it.
  if (dismissed || !(state === "off" || state === "needs-install")) return null;

  function dismiss() {
    localStorage.setItem(PROMPT_DISMISSED, "1");
    setDismissed(true);
  }

  return (
    <div className="relative mt-4 rounded-2xl bg-white dark:bg-slate-900 border border-amber-400/50 p-4">
      <button
        onClick={dismiss}
        aria-label="Not now"
        className="absolute top-3 right-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
      >
        <X size={16} />
      </button>
      <div className="flex gap-3 pr-5">
        <BellRing size={22} className="shrink-0 text-amber-500 mt-0.5" aria-hidden />
        <div>
          <p className="font-heading font-bold text-indigo-950 dark:text-white text-sm">
            Want a nudge before next week&apos;s deadline?
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Get a phone notification when a new week opens and the day before reviews are due.
          </p>
          {state === "needs-install" ? (
            <InstallSteps />
          ) : (
            <button
              onClick={turnOn}
              disabled={busy}
              className="font-heading mt-3 rounded-xl bg-amber-400 dark:bg-amber-500 text-white font-bold px-4 py-2 text-sm disabled:opacity-60"
            >
              {busy ? "Turning on…" : "Turn on notifications"}
            </button>
          )}
          {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
        </div>
      </div>
    </div>
  );
}
