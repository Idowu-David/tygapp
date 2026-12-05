import { Chapter } from "../models/Chapter";
import ReadingSchedule from "../models/ReadingSchedule";
import { Types } from "mongoose";

// Was missing clubId entirely, so two clubs reading two different books
// could collide on the same weekKey. clubId is now required and always
// comes from req.user.clubId in the controller — never from client input.
export const getReadingSchedule = async (
  clubId: Types.ObjectId | string,
  weekKey: string,
) => {
  return await ReadingSchedule.findOne({
    clubId,
    weekKey,
  });
};

// Was querying a field called `currentBookId`, which doesn't exist on this
// schema — the real field is `bookId` (see ReadingSchedule.ts). That bug
// meant this always returned an empty array, for every club.
export const readingHistory = async (
  clubId: Types.ObjectId,
  bookId: string,
) => {
  return await ReadingSchedule.find({
    clubId,
    bookId,
    status: { $ne: "draft" },
  });
};

export const newChapter = async (
  clubId: Types.ObjectId,
  bookId: Types.ObjectId,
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

export const findReadingSchedule = async (id: string) => {
  return await ReadingSchedule.findOne({
    chapterIds: id,
  });
};
