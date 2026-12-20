// src/lib/socket.ts
"use client";

import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";

// Socket.IO lives on the same server as the REST API, at its origin
// (http://localhost:5000, not .../api). The httpOnly login cookie is sent on
// the handshake because of withCredentials, so there's no separate login.
//
// One connection per signed-in user, kept open across pages: chat uses it
// for messages, and every page uses it for live updates (notifications,
// leaderboard, team changes). On the server each connection is in its
// user's channel and its club's channel.
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(new URL(API_URL).origin, { withCredentials: true });
  }
  return socket;
}

// Called on logout, so a different user logging in on the same device never
// reuses the previous person's connection.
export function closeSocket() {
  socket?.disconnect();
  socket = null;
}

// Run `onChange` whenever the server sends any of `events`, and again after
// a reconnect (anything sent while offline was missed). Bursts are merged:
// one review can award several points at once, which should mean one
// refetch, not five.
export function useLiveRefresh(
  events: string[],
  onChange: () => void,
  enabled = true,
) {
  const callback = useRef(onChange);
  useEffect(() => {
    callback.current = onChange;
  });

  const key = events.join("|");
  useEffect(() => {
    if (!enabled) return;
    const s = getSocket();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = () => {
      clearTimeout(timer);
      timer = setTimeout(() => callback.current(), 300);
    };
    // The first connect isn't a reconnect: the page has just loaded its data.
    let connectedBefore = s.connected;
    const onConnect = () => {
      if (connectedBefore) fire();
      connectedBefore = true;
    };

    const names = key ? key.split("|") : []; // [] = reconnects only
    for (const e of names) s.on(e, fire);
    s.on("connect", onConnect);
    return () => {
      clearTimeout(timer);
      for (const e of names) s.off(e, fire);
      s.off("connect", onConnect);
    };
  }, [key, enabled]);
}
