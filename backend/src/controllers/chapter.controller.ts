import { Response } from "express";
import { isValidObjectId } from "mongoose";
import {
  readingHistory,
  newChapter,
  listBookChapters,
} from "../services/chapter.service";
import { AuthRequest } from "../types";
import { findClub } from "../services/club.service";
import { findBook } from "../services/book.service";
import { getOrCreateReadingLog, markDayRead } from "../services/readingLog.service";
import { findReadingScheduleById } from "../services/readingSchedule.service";
import { awardDailyRead } from "../services/points.service";

// The current week's schedule and closing a schedule are handled by
// readingSchedule.controller.ts (GET /reading-schedule/current and
// PATCH /reading-schedule/:id/close). The old getCurrentChapter and
// closeReadingSchedule duplicates that lived here were retired.

// GET /chapters  (published/closed schedules for the club's current book)
export const getBookHistory = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;

    if (!clubId) {
      return res.status(400).json({
        status: "error",
        error: { code: "CLUB_ID_ERROR", message: "Club ID is required" },
      });
    }

    const club = await findClub(clubId);
    const currentBookId = club?.settings.currentBookId;

    // Without this check, String(undefined) === "undefined" was sent as the
    // bookId, which fails to cast and surfaced as a 500.
    if (!currentBookId) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "NO_CURRENT_BOOK",
          message: "Your club has no current book set",
        },
      });
    }

    const bookHistory = await readingHistory(clubId, currentBookId);

    return res.status(200).json({
      status: "success",
      message: "Book History fetched successfully",
      data: bookHistory,
    });
  } catch (error) {
    console.error(`An internal server error occured: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// POST /chapters
export const addChapter = async (req: AuthRequest, res: Response) => {
  try {
    const { number, title, keyScripture } = req.body;
    const clubId = req.user?.clubId;

    if (!clubId) {
      return res.status(400).json({
        status: "error",
        error: { code: "CLUB_ID_ERROR", message: "Club ID is required" },
      });
    }

    if (!number || !title || !keyScripture) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "INCOMPLETE_PAYLOAD",
          message: "All input fields are required",
        },
      });
    }

    // A non-numeric number used to fail Mongoose's cast and surface as a 500.
    if (!Number.isInteger(Number(number)) || Number(number) < 1) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "VALIDATION_ERROR",
          message: "Chapter number must be a whole number of 1 or more.",
        },
      });
    }

    const club = await findClub(clubId);

    if (!club) {
      return res.status(400).json({
        status: "error",
        error: { code: "CLUB_NOT_FOUND", message: "Club does not exist" },
      });
    }

    const bookId = club.settings.currentBookId;

    if (!bookId) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "NO_CURRENT_BOOK",
          message: "Set the club's current book before adding chapters",
        },
      });
    }

    const chapter = await newChapter(
      clubId,
      bookId,
      number,
      title,
      keyScripture,
    );

    if (!chapter) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "NEW_CHAPTER_ERROR",
          message: "New chapter could not be added",
        },
      });
    }

    return res.status(201).json({
      status: "success",
      message: "Successfully added a new chapter",
      data: chapter,
    });
  } catch (error: any) {
    // Unique {bookId, number}: that chapter number already exists.
    if (error?.code === 11000) {
      return res.status(409).json({
        status: "error",
        error: {
          code: "CHAPTER_EXISTS",
          message: "This book already has a chapter with that number.",
        },
      });
    }
    console.error(`An internal server error occured: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// GET /chapters/current-book  (leader)
// The club's current book and all its chapters, with the weeks each one is
// already scheduled in. Feeds the "new reading week" form.
export const getCurrentBookChapters = async (
  req: AuthRequest,
  res: Response,
) => {
  try {
    const clubId = req.user?.clubId;

    if (!clubId) {
      return res.status(400).json({
        status: "error",
        error: { code: "CLUB_ID_ERROR", message: "Club ID is required" },
      });
    }

    const club = await findClub(clubId);
    const bookId = club?.settings.currentBookId;

    if (!bookId) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "NO_CURRENT_BOOK",
          message: "Your club has no current book set",
        },
      });
    }

    const book = await findBook(bookId, clubId);
    if (!book) {
      return res.status(404).json({
        status: "error",
        error: {
          code: "BOOK_NOT_FOUND",
          message: "The club's current book could not be found",
        },
      });
    }

    const chapters = await listBookChapters(clubId, bookId);

    return res.status(200).json({
      status: "success",
      data: {
        book: { id: String(book._id), title: book.title, author: book.author },
        chapters,
      },
    });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// The schedule id in the URL comes from the client, so confirm it belongs to
// the caller's club before creating or touching a ReadingLog against it.
// Without this, a user could create logs against another club's schedule.
const findClubSchedule = async (clubId: string, scheduleId: string) => {
  if (!isValidObjectId(scheduleId)) return null;
  return findReadingScheduleById(clubId, scheduleId);
};

// GET /chapters/:id/reading  (id = ReadingSchedule id)
// Returns the logged-in user's own reading progress against this week's schedule.
export const getReadingLog = async (req: AuthRequest, res: Response) => {
  try {
    const scheduleId = req.params.id as string;
    const userId = req.user?.id;
    const clubId = req.user?.clubId;

    if (!userId || !clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    if (!(await findClubSchedule(String(clubId), scheduleId))) {
      return res.status(404).json({
        status: "error",
        error: { code: "NOT_FOUND", message: "Reading schedule not found" },
      });
    }

    const log = await getOrCreateReadingLog(userId, scheduleId, clubId);

    return res.status(200).json({
      status: "success",
      data: {
        status: log.status,
        percent: log.percent,
        dailyReads: log.dailyReads,
      },
    });
  } catch (error) {
    console.error(`An internal server error occured: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// POST /chapters/:id/reading/daily  (id = ReadingSchedule id)
// This is what Home's "I read today" button will actually call once wired up.
export const logDailyReading = async (req: AuthRequest, res: Response) => {
  try {
    const scheduleId = req.params.id as string;
    const userId = req.user?.id;
    const clubId = req.user?.clubId;

    if (!userId || !clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    // Same rule as submissions: admins run the club and aren't ranked, so
    // they don't log reading or earn points.
    if (req.user?.role === "admin") {
      return res.status(403).json({
        status: "error",
        error: { code: "FORBIDDEN", message: "Admins don't log reading." },
      });
    }

    const schedule = await findClubSchedule(String(clubId), scheduleId);
    if (!schedule) {
      return res.status(404).json({
        status: "error",
        error: { code: "NOT_FOUND", message: "Reading schedule not found" },
      });
    }

    // Monday = 0 ... Sunday = 6. This assumes one timezone for now and
    // ignores the club's configured settings.timezone — fine for an MVP in
    // a single timezone, worth revisiting if that ever changes.
    const jsDay = new Date().getDay(); // JS: Sunday = 0 ... Saturday = 6
    const dayIndex = (jsDay + 6) % 7; // rotate so Monday = 0

    const { log, newlyRead } = await markDayRead(
      userId,
      scheduleId,
      clubId,
      dayIndex,
    );

    // 1 point for a newly marked day, max 3 per week (enforced in
    // awardDailyRead). Only while the week is open, not once it's closed.
    const pointsAwarded =
      newlyRead && schedule.status === "published"
        ? await awardDailyRead({
            clubId,
            userId,
            scheduleId,
            weekKey: schedule.weekKey,
          })
        : 0;

    return res.status(200).json({
      status: "success",
      message: "Reading logged for today",
      data: {
        status: log.status,
        percent: log.percent,
        dailyReads: log.dailyReads,
        pointsAwarded,
      },
    });
  } catch (error) {
    console.error(`An internal server error occured: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};
