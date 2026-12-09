import { Types } from "mongoose";
import User from "../models/User";
import { PointsLog } from "../models/PointsLog";
import ReadingSchedule from "../models/ReadingSchedule";
import { getISOWeekKey } from "./readingSchedule.service";

export type LeaderboardPeriod = "week" | "all";

export interface LeaderboardRow {
  rank: number;
  userId: string;
  displayName: string; // first name + last initial, never the full surname
  points: number;
  isMe: boolean;
}

// "This week" = the week of the club's current published schedule (points
// are tagged with that schedule's weekKey). Between schedules, fall back to
// the calendar week, which will simply show everyone on 0.
async function currentWeekKey(clubId: Types.ObjectId): Promise<string> {
  const now = new Date();
  const current = await ReadingSchedule.findOne({
    clubId,
    status: "published",
    startDay: { $lte: now },
    deadline: { $gte: now },
  })
    .sort({ startDay: -1 })
    .select("weekKey")
    .lean();
  return current?.weekKey ?? getISOWeekKey(now);
}

// Totals are summed from PointsLog, the ledger every award goes through, so
// the board can never disagree with it. At club scale (tens to hundreds of
// members) this is cheap; if it ever isn't, switch "all" to UserStat and
// cache the result for a few seconds (spec 12.4).
export async function getLeaderboard(
  clubIdInput: Types.ObjectId | string,
  userId: string,
  period: LeaderboardPeriod,
) {
  const clubId = new Types.ObjectId(String(clubIdInput));
  const weekKey = period === "week" ? await currentWeekKey(clubId) : undefined;

  const [members, totals] = await Promise.all([
    // Admins run the club; they are not readers in it, so they never rank.
    User.find({ clubId, status: { $ne: "deactivated" }, role: { $ne: "admin" } })
      .select("firstName lastName")
      .lean(),
    PointsLog.aggregate<{ _id: Types.ObjectId; points: number; lastAt: Date }>([
      { $match: weekKey ? { clubId, weekKey } : { clubId } },
      {
        $group: {
          _id: "$userId",
          points: { $sum: "$points" },
          lastAt: { $max: "$createdAt" },
        },
      },
    ]),
  ]);

  const byUser = new Map(totals.map((t) => [t._id.toString(), t]));

  const rows = members.map((m) => {
    const id = m._id.toString();
    const t = byUser.get(id);
    const last = (m.lastName ?? "").trim();
    return {
      userId: id,
      displayName: last ? `${m.firstName} ${last[0].toUpperCase()}.` : m.firstName,
      points: t?.points ?? 0,
      // When the member reached their current total — used to break ties.
      reachedAt: t?.lastAt?.getTime() ?? Infinity,
      isMe: id === userId,
    };
  });

  // Spec 5.6: highest points first; on a tie, whoever got there first wins;
  // then alphabetical.
  rows.sort(
    (a, b) =>
      b.points - a.points ||
      a.reachedAt - b.reachedAt ||
      a.displayName.localeCompare(b.displayName),
  );

  const ranked: LeaderboardRow[] = rows.map(({ reachedAt: _r, ...row }, i) => ({
    rank: i + 1,
    ...row,
  }));

  const me = ranked.find((r) => r.isMe) ?? null;

  return {
    period,
    weekKey: weekKey ?? null,
    rows: ranked,
    me: me ? { rank: me.rank, points: me.points } : null,
  };
}
