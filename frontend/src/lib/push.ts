// src/lib/push.ts
"use client";

import { apiRequest } from "@/lib/apiClient";

// Phone notifications (Web Push), the app-icon badge and the in-app chime.
//
// Push status lives in three places, and they must agree:
//   - the browser's permission (asked once; only the person can undo "Block"),
//   - this device's push subscription,
//   - the server's copy of that subscription, tied to the signed-in member.
// PUSH_KEY records that the member chose "on" for this device, so a
// subscription is only ever re-sent to the server when they asked for it.

const PUSH_KEY = "tyg:push";
const SOUND_KEY = "tyg:sound";

export type PushState =
  | "unsupported" // this browser can't do push at all
  | "needs-install" // iPhone/iPad in Safari: Add to Home Screen first
  | "blocked" // they tapped Block; only their settings can undo it
  | "off"
  | "on";

export function isIOS() {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    // iPadOS reports itself as a Mac with a touch screen.
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isInstalled() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function supported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function registerServiceWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker
    .register("/sw.js", { scope: "/", updateViaCache: "none" })
    .catch(() => null);
}

export async function getPushState(): Promise<PushState> {
  if (!supported()) return isIOS() && !isInstalled() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted" || localStorage.getItem(PUSH_KEY) !== "on") {
    return "off";
  }
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

// Must be called from a tap: browsers only show the permission prompt then.
// Resolves to the new state.
export async function enablePush(): Promise<PushState> {
  if (!supported()) return getPushState();
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";

  const { key } = await apiRequest<{ key: string | null }>("/notifications/push/key");
  if (!key) throw new Error("Phone notifications aren't set up on the server yet.");

  await registerServiceWorker();
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(key),
    }));
  await apiRequest("/notifications/push/subscribe", {
    method: "POST",
    body: JSON.stringify(sub.toJSON()),
  });
  localStorage.setItem(PUSH_KEY, "on");
  return "on";
}

// Turn push off on this device (settings switch, and on logout so the next
// person to sign in here doesn't get the previous member's notifications).
export async function disablePush() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(PUSH_KEY);
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await apiRequest("/notifications/push/unsubscribe", {
    method: "POST",
    body: JSON.stringify({ endpoint: sub.endpoint }),
  }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

// On each visit: if they turned push on here, make sure the server still has
// this device (subscriptions can be renewed by the browser).
export async function syncPush() {
  if ((await getPushState()) !== "on") return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await apiRequest("/notifications/push/subscribe", {
    method: "POST",
    body: JSON.stringify(sub.toJSON()),
  }).catch(() => {});
}

// --- app icon badge (installed app only; ignored elsewhere) ---

export function setAppBadge(count: number) {
  const nav = typeof navigator !== "undefined"
    ? (navigator as Navigator & {
        setAppBadge?: (n: number) => Promise<void>;
        clearAppBadge?: () => Promise<void>;
      })
    : null;
  if (!nav?.setAppBadge) return;
  (count > 0 ? nav.setAppBadge(count) : nav.clearAppBadge!()).catch(() => {});
}

// --- in-app chime ---

export function soundOn() {
  return typeof window !== "undefined" && localStorage.getItem(SOUND_KEY) !== "off";
}

export function setSoundOn(on: boolean) {
  localStorage.setItem(SOUND_KEY, on ? "on" : "off");
}

let audio: AudioContext | null = null;

// Browsers only allow sound after the person has tapped the page. Call this
// once; the audio is unlocked on their first tap.
export function primeChime() {
  if (typeof window === "undefined") return;
  const unlock = () => {
    try {
      audio ??= new AudioContext();
      if (audio.state === "suspended") audio.resume().catch(() => {});
    } catch {
      /* no Web Audio: stay silent */
    }
  };
  window.addEventListener("pointerdown", unlock, { once: true, capture: true });
  window.addEventListener("keydown", unlock, { once: true, capture: true });
}

// A soft two-note "ding-dong", made in code so there's no sound file.
export function playChime() {
  if (!soundOn() || !audio || audio.state !== "running") return;
  const now = audio.currentTime;
  [
    { freq: 880, at: 0 }, // A5
    { freq: 1318.5, at: 0.12 }, // E6
  ].forEach(({ freq, at }) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(0.18, now + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.6);
    osc.connect(gain).connect(audio!.destination);
    osc.start(now + at);
    osc.stop(now + at + 0.65);
  });
}
