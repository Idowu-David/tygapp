import "dotenv/config";
import mongoose from "mongoose";
import { Book } from "../models/Book";
import { getClubId } from "../services/club.service";

// The club this book belongs to — must match a real club's joinCode
// (set by seedClub.ts, or via env so you don't have to edit this file per run).
const JOIN_CODE = process.env.SEED_JOIN_CODE || "TYG";

// EDIT ME — replace with your real book's details.
const BOOK_DATA = {
  title: "The Believer's Authority",
  author: "Kenneth E. Hagin",
  noOfPages: 112,
  noOfChapters: 8, // must match the number of entries you put in seedChapters.ts
  sourceLink: {
    label: "Kenneth Hagin Ministries",
    url: "https://www.rhema.org/",
  },
  startedAt: new Date("2026-01-05"),
};

async function seedBook() {
  await mongoose.connect(process.env.MONGODB_URI!);

  const club = await getClubId(JOIN_CODE);
  if (!club) {
    throw new Error(
      `No club found for join code "${JOIN_CODE}" — run seedClub.ts first.`,
    );
  }

  // Idempotent: re-running this script won't create duplicate books.
  const existing = await Book.findOne({
    clubId: club._id,
    title: BOOK_DATA.title,
  });

  if (existing) {
    console.log(
      `Book "${BOOK_DATA.title}" already exists for this club — skipping (id: ${existing._id}).`,
    );
  } else {
    const book = await Book.create({ ...BOOK_DATA, clubId: club._id });
    console.log(`Created book "${book.title}" (id: ${book._id}).`);
  }

  await mongoose.disconnect();
}

seedBook().catch((err) => {
  console.error("seedBook failed:", err);
  process.exit(1);
});
