// src/lib/socket.ts
"use client";

import { io, Socket } from "socket.io-client";

// Socket.IO lives on the same server as the REST API, at its origin
// (http://localhost:5000, not .../api). The httpOnly login cookie is sent on
// the handshake because of withCredentials, so there's no separate login.
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000/api";

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(new URL(API_URL).origin, { withCredentials: true });
  }
  return socket;
}

// Called on logout and when leaving chat, so a different user logging in on
// the same device never reuses the previous person's connection.
export function closeSocket() {
  socket?.disconnect();
  socket = null;
}
