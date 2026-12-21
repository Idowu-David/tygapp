import { Types } from "mongoose";
import { Notification, NotificationType } from "../models/Notification";
import { Club } from "../models/Club";
import User from "../models/User";
import { getLeaderboard } from "./leaderboard.service";
import { emitToUsers } from "../realtime/socket";
import { sendPush, shouldPush } from "./push.service";

type Id = Types.ObjectId | string;

const PAGE = 30;

// Send the same notification to one or more people. Notifications are a
// side effect of something that already succeeded (a team change, an award),
// so a failure here is logged and swallowed rather than failing the request.
export async function notify(
  clubId: Id,
  userIds: Id[],
  type: NotificationType,
  message: string,
  link?: string,
) {
  if (userIds.length === 0) return;
  try {
    const docs = await Notification.insertMany(
      userIds.map((userId) => ({ clubId, userId, type, message, link })),
    );
    // Push each person their own copy so the bell updates instantly.
    for (const n of docs) {
      emitToUsers([String(n.userId)], "notification:new", {
        id: String(n._id),
        type: n.type,
        message: n.message,
        link: n.link ?? null,
        read: false,
        createdAt: n.createdAt.toISOString(),
      });
    }
  } catch (err) {
    console.error(`Could not save notifications (${type}): ${err}`);
    return;
  }
  // And to their phones, for the kinds worth a buzz. Not awaited: the
  // request that caused this shouldn't wait on Google or Apple.
  if (shouldPush(type)) {
    sendPush(userIds, type, message, link).catch((err) =>
      console.error(`Push send failed (${type}): ${err}`),
    );
  }
}

// The bell: newest first, plus how many are unread.
export async function listNotifications(userId: Id) {
  const [items, unread] = await Promise.all([
    Notification.find({ userId })
      .sort({ createdAt: -1 })
      .limit(PAGE)
      .select("type message link read createdAt")
      .lean(),
    Notification.countDocuments({ userId, read: false }),
  ]);
  return {
    unread,
    items: items.map((n) => ({
      id: String(n._id),
      type: n.type,
      message: n.message,
      link: n.link ?? null,
      read: n.read,
      createdAt: n.createdAt.toISOString(),
    })),
  };
}

export async function markAllRead(userId: Id) {
  await Notification.updateMany({ userId, read: false }, { $set: { read: true } });
}

// Called after any points change. If someone new is now #1 all-time, tell
// them once. The conditional update makes this safe when several awards
// land at the same moment: only the call that actually changes
// topReaderId sends the notification.
export async function checkTopReader(clubIdInput: Id) {
  try {
    const clubId = new Types.ObjectId(String(clubIdInput));
    const board = await getLeaderboard(clubId, "", "all");
    const top = board.rows[0];
    if (!top || top.points <= 0) return;

    const topId = new Types.ObjectId(top.userId);
    const res = await Club.updateOne(
      { _id: clubId, topReaderId: { $ne: topId } },
      { $set: { topReaderId: topId } },
    );
    if (res.modifiedCount === 1) {
      await notify(
        clubId,
        [topId],
        "TOP_READER",
        `🏆 You're #1 on the leaderboard with ${top.points} points!`,
        "/board",
      );
    }
  } catch (err) {
    console.error(`Leaderboard check failed: ${err}`);
  }
}

// Everyone who reads in the club (not admins, not deactivated accounts).
export async function readerIds(clubId: Id) {
  const users = await User.find({
    clubId,
    role: { $ne: "admin" },
    status: { $ne: "deactivated" },
  })
    .select("_id")
    .lean();
  return users.map((u) => u._id);
}
