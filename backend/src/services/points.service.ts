import { Types } from "mongoose";
import { PointsLog, PointCode } from "../models/PointsLog";
import UserStat from "../models/UserStat";
import { checkTopReader } from "./notification.service";
import { emitToClub, emitToUsers } from "../realtime/socket";

// Points per event, from the spec's points table (section 5.2). The club
// model has a pointsConfig, but its keys (checkin, reflection, quiz...)
// don't match these codes yet, so the values live here for now.
export const POINTS = {
  TAKEAWAY: 2,
  APPLY: 2,
  DAILY_READ: 1,
  STAR_BONUS: 1,
  STREAK_BONUS: 3,
} as const;

export const DAILY_READ_WEEKLY_CAP = 3;
export const STREAK_BONUS_MIN_WEEKS = 3;

type Id = Types.ObjectId | string;

export interface AwardInput {
  clubId: Id;
  userId: Id;
  weekKey: string;
  code: PointCode;
  points: number; // negative for removals
  refType?: "submission" | "readingLog" | "manual";
  refId?: Id;
  idempotencyKey: string;
  reason?: string;
  createdBy: "system" | Id;
}

const monthKey = (d = new Date()) =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

// The single entry point for every point change in the app.
//
// 1. Insert the PointsLog row. Its idempotencyKey is unique, so if this exact
//    award was already made (a retry, a double tap), the insert fails with
//    11000 and we award nothing — that's the guarantee against double awards.
// 2. Add the points to UserStat.totalPoints.
//
// The database is a single local MongoDB (not a replica set), so these two
// writes can't share a transaction. If the process died between them, the
// ledger stays correct and UserStat can be rebuilt from PointsLog.
//
// Returns the points actually awarded (0 if it was a duplicate).
export async function awardPoints(input: AwardInput): Promise<number> {
  try {
    await PointsLog.create({
      clubId: input.clubId,
      userId: input.userId,
      weekKey: input.weekKey,
      month: monthKey(),
      code: input.code,
      points: input.points,
      refType: input.refType,
      refId: input.refId,
      idempotencyKey: input.idempotencyKey,
      reason: input.reason,
      createdBy: input.createdBy,
    });
  } catch (err: any) {
    if (err?.code === 11000) return 0; // already awarded
    throw err;
  }

  await UserStat.updateOne(
    { userId: input.userId, clubId: input.clubId },
    { $inc: { totalPoints: input.points } },
    { upsert: true },
  );

  // Not awaited: the award has happened; announcing a new #1 is a side
  // effect and shouldn't slow down (or fail) the request that earned it.
  if (input.points !== 0) {
    void checkTopReader(input.clubId);
    // Live updates: the earner's own points/streak, and everyone's board.
    emitToUsers([String(input.userId)], "stats:changed");
    emitToClub(String(input.clubId), "leaderboard:changed");
  }

  return input.points;
}

// "I read today": 1 point, at most 3 per week. The cap is enforced by the
// key itself: the only keys allowed are slot 0, 1 and 2 for this week, so even
// two simultaneous taps can't push past 3 (one of them just hits a duplicate).
export async function awardDailyRead(params: {
  clubId: Id;
  userId: Id;
  scheduleId: Id;
  weekKey: string;
}): Promise<number> {
  const used = await PointsLog.countDocuments({
    userId: params.userId,
    clubId: params.clubId,
    weekKey: params.weekKey,
    code: "DAILY_READ",
  });
  if (used >= DAILY_READ_WEEKLY_CAP) return 0;

  return awardPoints({
    clubId: params.clubId,
    userId: params.userId,
    weekKey: params.weekKey,
    code: "DAILY_READ",
    points: POINTS.DAILY_READ,
    refType: "readingLog",
    refId: params.scheduleId,
    idempotencyKey: `DAILY_READ:${params.userId}:${params.weekKey}:${used}`,
    createdBy: "system",
  });
}
