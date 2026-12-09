import "dotenv/config";
import mongoose from "mongoose";
import { Book } from "../models/Book";
import { Chapter } from "../models/Chapter";
import { getClubId } from "../services/club.service";

const JOIN_CODE = process.env.SEED_JOIN_CODE || "TYG";

// Must match BOOK_DATA.title in seedBook.ts exactly — this is how we find
// the right book to attach these chapters to.
const BOOK_TITLE = "The Believer's Authority";

// EDIT ME — one entry per chapter, in order. Length should match the book's
// noOfChapters in seedBook.ts (the script warns, but doesn't block, if not).
const CHAPTERS: { number: number; title: string; keyScripture: string[] }[] = [
  {
    number: 1,
    title: "Satan's Fall and His Kingdom",
    keyScripture: ["Ezekiel 28:12-17", "Isaiah 14:12-15"],
  },
  {
    number: 2,
    title: "Satan's Headquarters",
    keyScripture: ["Ephesians 6:12"],
  },
  {
    number: 3,
    title: "God's Plan of Redemption", 
    keyScripture: ["Genesis 1:26-28"],
  },
  // ... add the remaining chapters up to noOfChapters
];

async function seedChapters() {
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
      `No book titled "${BOOK_TITLE}" found for this club — run seedBook.ts first.`,
    );
  }

  if (CHAPTERS.length !== book.noOfChapters) {
    console.warn(
      `Warning: CHAPTERS has ${CHAPTERS.length} entries but the book's noOfChapters is ${book.noOfChapters} — these should match.`,
    );
  }

  // Idempotent: the unique index on {bookId, number} means re-running this
  // script updates existing chapters in place instead of duplicating them.
  for (const chapterData of CHAPTERS) {
    const result = await Chapter.findOneAndUpdate(
      { bookId: book._id, number: chapterData.number },
      {
        $set: {
          clubId: club._id,
          bookId: book._id,
          title: chapterData.title,
          keyScripture: chapterData.keyScripture,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    console.log(
      `Chapter ${result.number}: "${result.title}" (id: ${result._id})`,
    );
  }

  await mongoose.disconnect();
}

seedChapters().catch((err) => {
  console.error("seedChapters failed:", err);
  process.exit(1);
});
