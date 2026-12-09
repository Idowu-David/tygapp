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
