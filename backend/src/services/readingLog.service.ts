// src/services/readingLog.service.ts
import ReadingLog from "../models/ReadingLog";
import { Types } from "mongoose";

export const findReadingLog = async (
  userId: Types.ObjectId | string,
  scheduleId: Types.ObjectId | string,
) => {
  return await ReadingLog.findOne({ userId, scheduleId });
};

// Returns the user's log for this week's schedule, creating an empty one on
// first touch. This means the frontend always gets a real object back (0%,
// not_started, all-false dailyReads) instead of a 404 on a brand new week
// before the user has done anything yet.
export const getOrCreateReadingLog = async (
  userId: Types.ObjectId | string,
  scheduleId: Types.ObjectId | string,
  clubId: Types.ObjectId | string,
) => {
  const existing = await findReadingLog(userId, scheduleId);
  if (existing) return existing;

  return await ReadingLog.create({ userId, scheduleId, clubId });
};

// Marks a single day as read and recalculates percent/status from it.
// `dayIndex` (0 = Monday ... 6 = Sunday) is computed by the caller — kept
// out of this function so the service layer doesn't need to know about
// timezones or "what day is it".
//
// `newlyRead` is true only when this call actually marked a day that wasn't
// marked before — the daily-read point is awarded only in that case.
export const markDayRead = async (
  userId: Types.ObjectId | string,
  scheduleId: Types.ObjectId | string,
  clubId: Types.ObjectId | string,
  dayIndex: number,
) => {
  const log = await getOrCreateReadingLog(userId, scheduleId, clubId);
  const newlyRead = !log.dailyReads[dayIndex];

  if (newlyRead) {
    log.dailyReads[dayIndex] = true;

    const daysRead = log.dailyReads.filter(Boolean).length;
    log.percent = Math.round((daysRead / log.dailyReads.length) * 100);

    if (log.status === "not_started") log.status = "reading";
    if (log.percent >= 100) log.status = "finished";

    await log.save();
  }

  return { log, newlyRead };
};
