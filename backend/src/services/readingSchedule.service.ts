import { Types } from "mongoose";
import ReadingSchedule, { IReadingSchedule } from "../models/ReadingSchedule";
import { Book } from "../models/Book";
import { Chapter } from "../models/Chapter";

// bookId/chapterIds arrive in the request body, so before a schedule is
// allowed to reference them, confirm the book belongs to the caller's club
// and every chapter belongs to that book (and club). Without this a leader
// could build a schedule out of another club's book.
export const bookAndChaptersBelongToClub = async (
  clubId: Types.ObjectId | string,
  bookId: Types.ObjectId | string,
  chapterIds: (Types.ObjectId | string)[],
) => {
  const book = await Book.exists({ _id: bookId, clubId });
  if (!book) return false;

  const uniqueIds = [...new Set(chapterIds.map(String))];
  const matching = await Chapter.countDocuments({
    _id: { $in: uniqueIds },
    bookId,
    clubId,
  });
  return matching === uniqueIds.length;
};

// Simple ISO-8601 week key ("2026-W41"), computed in UTC. Note: the model's
// comment says weekKey should be "computed in the club's timezone" — this
// is a simplified version that doesn't do per-club timezone offsetting yet.
// If clubs span timezones where the week boundary matters, this needs
// revisiting; for a single-timezone club it's fine as is.
export const getISOWeekKey = (date: Date): string => {
  const d = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
  );
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(
    ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
  );
  return `${d.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;
};

interface CreateReadingScheduleInput {
  clubId: Types.ObjectId | string;
  bookId: Types.ObjectId | string;
  chapterIds: (Types.ObjectId | string)[];
  title: string;
  discussionQuestion: string;
  startDay: Date;
  deadline: Date;
  createdBy: Types.ObjectId | string;
  weekKey?: string; // optional override; computed from startDay otherwise
}

export const createReadingSchedule = async (
  input: CreateReadingScheduleInput,
) => {
  const weekKey = input.weekKey ?? getISOWeekKey(input.startDay);

  return ReadingSchedule.create({
    clubId: input.clubId,
    bookId: input.bookId,
    chapterIds: input.chapterIds,
    weekKey,
    title: input.title,
    discussionQuestion: input.discussionQuestion,
    startDay: input.startDay,
    deadline: input.deadline,
    createdBy: input.createdBy,
    status: "draft",
  });
};

export const findReadingScheduleById = async (
  clubId: Types.ObjectId | string,
  id: string,
) => {
  return ReadingSchedule.findOne({ _id: id, clubId });
};

export const listReadingSchedules = async (clubId: Types.ObjectId | string) => {
  return ReadingSchedule.find({ clubId }).sort({ startDay: -1 });
};

// "Current" = published, and today falls between startDay and deadline.
// If a club somehow has more than one that matches, the most recently
// started one wins. chapterIds is populated (number, title, keyScripture) so
// the Home page can show the chapter label and key scripture in one request.
export const getCurrentReadingSchedule = async (
  clubId: Types.ObjectId | string,
) => {
  const now = new Date();
  return ReadingSchedule.findOne({
    clubId,
    status: "published",
    startDay: { $lte: now },
    deadline: { $gte: now },
  })
    .sort({ startDay: -1 })
    .populate("chapterIds", "number title keyScripture");
};

// Only a draft can be edited — once published, content shouldn't shift
// under people who've already started reading it.
export const updateDraftReadingSchedule = async (
  clubId: Types.ObjectId | string,
  id: string,
  updates: Partial<
    Pick<
      IReadingSchedule,
      | "title"
      | "discussionQuestion"
      | "chapterIds"
      | "startDay"
      | "deadline"
      | "bookId"
    >
  >,
) => {
  return ReadingSchedule.findOneAndUpdate(
    { _id: id, clubId, status: "draft" },
    { $set: updates },
    { returnDocument: "after" },
  );
};

export const publishReadingSchedule = async (
  clubId: Types.ObjectId | string,
  id: string,
) => {
  return ReadingSchedule.findOneAndUpdate(
    { _id: id, clubId, status: "draft" },
    { $set: { status: "published" } },
    { returnDocument: "after" },
  );
};

export const closeReadingSchedule = async (
  clubId: Types.ObjectId | string,
  id: string,
) => {
  return ReadingSchedule.findOneAndUpdate(
    { _id: id, clubId, status: "published" },
    { $set: { status: "closed", closedAt: new Date() } },
    { returnDocument: "after" },
  );
};
