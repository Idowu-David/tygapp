import "dotenv/config";
import mongoose from "mongoose";
import { Book } from "../models/Book";
import { Chapter } from "../models/Chapter";
import ReadingSchedule from "../models/ReadingSchedule";
import User from "../models/User";
import { getClubId } from "../services/club.service";
import {
  createReadingSchedule,
  publishReadingSchedule,
  getISOWeekKey,
} from "../services/readingSchedule.service";

const JOIN_CODE = process.env.SEED_JOIN_CODE || "TYG";
const BOOK_TITLE = "The Believer's Authority"; // must match seedBook.ts

// EDIT ME — which chapter number(s) this mock week bundles, plus its title
// and discussion question.
const CHAPTER_NUMBERS = [1];
const TITLE = "Week 1";
const DISCUSSION_QUESTION =
  "What stood out to you most from this chapter, and why?";

// How long this mock week runs: starts now, ends N days later.
const DURATION_DAYS = 7;

async function seedReadingSchedule() {
  await mongoose.connect(process.env.MONGODB_URI!);

  const club = await getClubId(JOIN_CODE);
  if (!club) {
    throw new Error(
      `No club found for join code "${JOIN_CODE}" — run seedClub.ts first.`,
    );
  }

  const book = await Book.findOne({ clubId: club._id, title: BOOK_TITLE });
  if (!book) {
    throw new Error(
      `No book titled "${BOOK_TITLE}" found — run seedBook.ts first.`,
    );
  }

  const chapters = await Chapter.find({
    bookId: book._id,
    number: { $in: CHAPTER_NUMBERS },
  }).sort({ number: 1 });

  if (chapters.length !== CHAPTER_NUMBERS.length) {
    throw new Error(
      `Expected chapters [${CHAPTER_NUMBERS.join(", ")}] but only found ${chapters.length} — run seedChapters.ts first.`,
    );
  }

  // `createdBy` needs a real user — grab a leader/admin in this club if one
  // exists, else any user, else fail with a clear message instead of
  // writing a bad reference.
  const createdByUser =
    (await User.findOne({
      clubId: club._id,
      role: { $in: ["leader", "admin"] },
    })) || (await User.findOne({ clubId: club._id }));

  if (!createdByUser) {
    throw new Error(
      `No user exists in this club yet — register at least one user before seeding a reading schedule.`,
    );
  }

  const startDay = new Date();
  const deadline = new Date(
    startDay.getTime() + DURATION_DAYS * 24 * 60 * 60 * 1000,
  );
  const weekKey = getISOWeekKey(startDay);

  // Idempotent on {clubId, weekKey} — safe to re-run.
  let schedule = await ReadingSchedule.findOne({ clubId: club._id, weekKey });

  if (schedule) {
    console.log(
      `Reading schedule for ${weekKey} already exists (status: ${schedule.status}).`,
    );
  } else {
    schedule = await createReadingSchedule({
      clubId: club._id,
      bookId: book._id,
      chapterIds: chapters.map((c) => c._id),
      title: TITLE,
      discussionQuestion: DISCUSSION_QUESTION,
      startDay,
      deadline,
      createdBy: createdByUser._id,
      weekKey,
    });
    console.log(
      `Created draft reading schedule "${schedule.title}" (${weekKey}).`,
    );
  }

  if (schedule.status === "draft") {
    const published = await publishReadingSchedule(
      club._id,
      schedule._id.toString(),
    );
    console.log(
      `Published reading schedule "${published?.title}" (${weekKey}).`,
    );
  } else {
    console.log(`Status is already "${schedule.status}" — nothing more to do.`);
  }

  await mongoose.disconnect();
}

seedReadingSchedule().catch((err) => {
  console.error("seedReadingSchedule failed:", err);
  process.exit(1);
});
