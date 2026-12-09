import { Chapter } from "../models/Chapter";
import ReadingSchedule from "../models/ReadingSchedule";
import { Types } from "mongoose";

// Reading-schedule lookups (current week, by id, close) live in
// readingSchedule.service.ts — the old getReadingSchedule/findReadingSchedule
// duplicates that used to be here were retired in favour of those.

// Was querying a field called `currentBookId`, which doesn't exist on this
// schema — the real field is `bookId` (see ReadingSchedule.ts). That bug
// meant this always returned an empty array, for every club.
export const readingHistory = async (
  clubId: Types.ObjectId | string,
  bookId: Types.ObjectId | string,
) => {
  return await ReadingSchedule.find({
    clubId,
    bookId,
    status: { $ne: "draft" },
  });
};

export const newChapter = async (
  clubId: Types.ObjectId | string,
  bookId: Types.ObjectId | string,
  number: number,
  title: string,
  keyScripture: string[],
) => {
  return await Chapter.create({
    clubId,
    bookId,
    title,
    keyScripture,
    number,
  });
};

// Chapters of one book in reading order, each with the reading weeks that
// already include it, so a leader building a new week can see what's been
// covered. Drafts are included: a chapter in a draft is planned, not free.
export const listBookChapters = async (
  clubId: Types.ObjectId | string,
  bookId: Types.ObjectId | string,
) => {
  const [chapters, schedules] = await Promise.all([
    Chapter.find({ clubId, bookId }).sort({ number: 1 }).lean(),
    ReadingSchedule.find({ clubId, bookId })
      .select("chapterIds weekKey status")
      .lean(),
  ]);

  return chapters.map((c) => ({
    id: String(c._id),
    number: c.number,
    title: c.title,
    keyScripture: c.keyScripture,
    scheduledIn: schedules
      .filter((s) => s.chapterIds.some((id) => String(id) === String(c._id)))
      .map((s) => ({ weekKey: s.weekKey, status: s.status })),
  }));
};
