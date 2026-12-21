import webpush from "web-push";
import { Types } from "mongoose";
import { env } from "../config/env";
import { PushSubscription } from "../models/PushSubscription";
import { Notification, NotificationType } from "../models/Notification";

type Id = Types.ObjectId | string;

// Web Push: a real phone/desktop notification, even with the app closed.
// The browser's push service (Google, Apple, Mozilla) delivers it; we only
// need the device's subscription and our VAPID key pair.

export const pushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

if (pushEnabled) {
  webpush.setVapidDetails(
    env.VAPID_SUBJECT ?? "mailto:admin@example.com",
    env.VAPID_PUBLIC_KEY!,
    env.VAPID_PRIVATE_KEY!,
  );
} else {
  console.warn("Push notifications are off: VAPID keys are not set.");
}

// Only what's worth buzzing someone's phone for. Everything still shows up
// in the in-app bell.
const PUSHED: ReadonlySet<NotificationType> = new Set<NotificationType>([
  "WEEK_PUBLISHED",
  "DEADLINE_REMINDER",
  "TAKEAWAY_STARRED",
  "TAKEAWAY_REMOVED",
  "TOP_READER",
  "TEAM_JOINED",
]);

export const shouldPush = (type: NotificationType) => PUSHED.has(type);

export async function saveSubscription(
  userId: Id,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
) {
  await PushSubscription.updateOne(
    { endpoint: sub.endpoint },
    { $set: { userId, keys: sub.keys } },
    { upsert: true },
  );
}

export async function removeSubscription(userId: Id, endpoint: string) {
  await PushSubscription.deleteOne({ userId, endpoint });
}

// Send one notification to every device of every person listed. Each
// payload carries that person's unread count, so the app icon badge is
// right. Devices the push service says are gone (404/410) are deleted.
export async function sendPush(
  userIds: Id[],
  type: NotificationType,
  message: string,
  link?: string,
) {
  if (!pushEnabled || userIds.length === 0) return;

  const ids = userIds.map((id) => new Types.ObjectId(String(id)));
  const [subs, counts] = await Promise.all([
    PushSubscription.find({ userId: { $in: ids } }).lean(),
    Notification.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { userId: { $in: ids }, read: false } },
      { $group: { _id: "$userId", n: { $sum: 1 } } },
    ]),
  ]);
  if (subs.length === 0) return;
  const unread = new Map(counts.map((c) => [String(c._id), c.n]));

  const dead: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      const payload = JSON.stringify({
        title: "TYG",
        body: message,
        link: link ?? "/home",
        tag: type, // a newer push of the same kind replaces the older one
        unread: unread.get(String(s.userId)) ?? 0,
      });
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: s.keys },
          payload,
          { TTL: 24 * 3600, urgency: "normal" },
        );
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) dead.push(s.endpoint);
        else console.error(`Push failed (${code ?? "?"}): ${err}`);
      }
    }),
  );
  if (dead.length) await PushSubscription.deleteMany({ endpoint: { $in: dead } });
}
