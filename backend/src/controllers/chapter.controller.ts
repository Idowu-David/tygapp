import { Request, Response } from "express";
import { getCurrentWeekKey } from "../utils/getCurrentWeek";
import {
  readingHistory,
  getReadingSchedule,
  newChapter,
  findReadingSchedule,
} from "../services/chapter.service";
import { AuthRequest } from "../types";
import { findClub } from "../services/club.service";
import { getOrCreateReadingLog, markDayRead } from '../services/readingLog.service';

// GET /chapters/current?weekKey
export const getCurrentChapter = async (req: AuthRequest, res: Response) => {
  try {
    const weekKeyQuery = req.query.weekKey as string;
    const weekKey = getCurrentWeekKey();
    const clubId = req.user?.clubId;

    // Was missing before: without this, getReadingSchedule had no way to
    // tell one club's current week apart from another club's.
    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    const schedule = await getReadingSchedule(clubId, weekKeyQuery || weekKey);

    if (!schedule) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "NO_SCHEDULE_FOR_WEEK",
          message: "Selected week has no chapter",
        },
      });
    }

    return res.status(200).json({
      status: "success",
      message: "Reading Schedule fetched successfully",
      data: schedule,
    });
  } catch (error) {
    console.error(`An internal server error occured: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// GET /chapters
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

    const bookHistory = await readingHistory(clubId, String(currentBookId));

    if (!bookHistory) {
      return res.status(400).json({
        status: "error",
        error: { code: "NO_CHAPTER", message: "Selected week has no chapter" },
      });
    }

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

    const club = await findClub(clubId);

    if (!club) {
      return res.status(400).json({
        status: "error",
        error: { code: "CLUB_NOT_FOUND", message: "Club does not exist" },
      });
    }

    const bookId = club.settings.currentBookId!;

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
  } catch (error) {
    console.error(`An internal server error occured: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// PATCH /chapters/:id/close  (id = ReadingSchedule id)
export const closeReadingSchedule = async (req: AuthRequest, res: Response) => {
  try {
    const id = req.params.id as string;

    const schedule = await findReadingSchedule(id);

    if (!schedule) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "NO_SCHEDULE",
          message: "No schedule was found for this id",
        },
      });
    }

    schedule.status = "closed";
    await schedule.save();

    return res.status(200).json({
      status: "success",
      message: "Reading schedule closed successfully",
      data: schedule,
    });
  } catch (error) {
    return res.status(400).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: `An error occured: ${error}` },
    });
  }
};

// GET /chapters/:id/reading  (id = ReadingSchedule id)
// Returns the logged-in user's own reading progress against this week's
// schedule. Previously an empty stub — there was no model to back it until
// ReadingLog was added.
export const getReadingLog = async (req: AuthRequest, res: Response) => {
  try {
    const scheduleId = req.params.id;
    const userId = req.user?.id;
    const clubId = req.user?.clubId;

    if (!userId || !clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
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
    const scheduleId = req.params.id;
    const userId = req.user?.id;
    const clubId = req.user?.clubId;

    if (!userId || !clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    // Monday = 0 ... Sunday = 6. This assumes one timezone for now and
    // ignores the club's configured settings.timezone — fine for an MVP in
    // a single timezone, worth revisiting if that ever changes.
    const jsDay = new Date().getDay(); // JS: Sunday = 0 ... Saturday = 6
    const dayIndex = (jsDay + 6) % 7; // rotate so Monday = 0

    const log = await markDayRead(userId, scheduleId, clubId, dayIndex);

    return res.status(200).json({
      status: "success",
      message: "Reading logged for today",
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
