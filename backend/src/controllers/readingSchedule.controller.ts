import { Response } from "express";
import { AuthRequest } from "../types";
import {
  createReadingSchedule,
  findReadingScheduleById,
  listReadingSchedules,
  getCurrentReadingSchedule,
  updateDraftReadingSchedule,
  publishReadingSchedule,
  closeReadingSchedule,
  bookAndChaptersBelongToClub,
} from "../services/readingSchedule.service";
import { notify, readerIds } from "../services/notification.service";

const FOREIGN_REFS_ERROR = {
  status: "error",
  error: {
    code: "VALIDATION_ERROR",
    message: "bookId and every chapterId must belong to your club's book.",
  },
};

// startDay/deadline arrive as strings. Invalid dates used to reach Mongoose
// as Invalid Date (a 500), and a deadline before the start was accepted.
const checkDates = (startDay: unknown, deadline: unknown) => {
  const start = new Date(startDay as string);
  const end = new Date(deadline as string);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return {
      status: "error",
      error: {
        code: "VALIDATION_ERROR",
        message: "startDay and deadline must be valid dates.",
      },
    };
  }
  if (end <= start) {
    return {
      status: "error",
      error: {
        code: "VALIDATION_ERROR",
        message: "The deadline must be after the start day.",
      },
    };
  }
  return null;
};

// Checked against the User role enum ("admin" | "leader" | "user"): leaders
// and admins can create/edit/publish/close a schedule; plain users can only read.
const LEADER_ROLES = ["leader", "admin"];
const isLeader = (role?: string) => !!role && LEADER_ROLES.includes(role);

// POST /reading-schedule
export const create = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;
    const createdBy = req.user?.id;
    const role = req.user?.role;

    if (!clubId || !createdBy) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    if (!isLeader(role)) {
      return res.status(403).json({
        status: "error",
        error: {
          code: "FORBIDDEN",
          message: "Only club leaders can create a reading schedule.",
        },
      });
    }

    const {
      bookId,
      chapterIds,
      title,
      discussionQuestion,
      startDay,
      deadline,
      weekKey,
    } = req.body;

    if (
      !bookId ||
      !chapterIds?.length ||
      !title ||
      !discussionQuestion ||
      !startDay ||
      !deadline
    ) {
      return res.status(400).json({
        status: "error",
        error: {
          code: "INCOMPLETE",
          message:
            "bookId, chapterIds, title, discussionQuestion, startDay and deadline are required",
        },
      });
    }

    const datesError = checkDates(startDay, deadline);
    if (datesError) return res.status(400).json(datesError);

    if (!(await bookAndChaptersBelongToClub(clubId, bookId, chapterIds))) {
      return res.status(400).json(FOREIGN_REFS_ERROR);
    }

    const schedule = await createReadingSchedule({
      clubId,
      bookId,
      chapterIds,
      title,
      discussionQuestion,
      startDay: new Date(startDay),
      deadline: new Date(deadline),
      createdBy,
      weekKey,
    });

    return res.status(201).json({ status: "success", data: schedule });
  } catch (error: any) {
    // The unique {clubId, weekKey} index catching a second schedule for a
    // week that already has one.
    if (error?.code === 11000) {
      return res.status(409).json({
        status: "error",
        error: {
          code: "CONFLICT",
          message: "A reading schedule for this week already exists.",
        },
      });
    }

    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// GET /reading-schedule/current
export const getCurrent = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;
    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    const schedule = await getCurrentReadingSchedule(clubId);

    if (!schedule) {
      return res.status(404).json({
        status: "error",
        error: {
          code: "NOT_FOUND",
          message: "No published reading schedule is active right now.",
        },
      });
    }

    return res.status(200).json({ status: "success", data: schedule });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// GET /reading-schedule/:id
export const getById = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;
    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    const schedule = await findReadingScheduleById(
      clubId,
      req.params.id as string,
    );

    if (!schedule) {
      return res.status(404).json({
        status: "error",
        error: { code: "NOT_FOUND", message: "Reading schedule not found" },
      });
    }

    return res.status(200).json({ status: "success", data: schedule });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// GET /reading-schedule  (history for the club, newest first)
export const list = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;
    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    const schedules = await listReadingSchedules(clubId);

    return res.status(200).json({
      status: "success",
      data: schedules,
      count: schedules.length,
    });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// PATCH /reading-schedule/:id  (only while status is "draft")
export const update = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;
    const role = req.user?.role;

    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    if (!isLeader(role)) {
      return res.status(403).json({
        status: "error",
        error: {
          code: "FORBIDDEN",
          message: "Only club leaders can edit a reading schedule.",
        },
      });
    }

    const {
      title,
      discussionQuestion,
      chapterIds,
      startDay,
      deadline,
      bookId,
    } = req.body;

    const updates: Record<string, unknown> = {};
    if (title !== undefined) updates.title = title;
    if (discussionQuestion !== undefined)
      updates.discussionQuestion = discussionQuestion;
    if (chapterIds !== undefined) updates.chapterIds = chapterIds;
    if (bookId !== undefined) updates.bookId = bookId;
    if (startDay !== undefined) updates.startDay = new Date(startDay);
    if (deadline !== undefined) updates.deadline = new Date(deadline);

    const id = req.params.id as string;

    // If either reference changes, re-check the resulting book + chapters
    // pair (falling back to the stored values for whichever wasn't sent).
    if (bookId !== undefined || chapterIds !== undefined) {
      const existing = await findReadingScheduleById(clubId, id);
      if (existing) {
        const ok = await bookAndChaptersBelongToClub(
          clubId,
          bookId ?? existing.bookId,
          chapterIds ?? existing.chapterIds,
        );
        if (!ok) return res.status(400).json(FOREIGN_REFS_ERROR);
      }
    }

    const schedule = await updateDraftReadingSchedule(clubId, id, updates);

    if (!schedule) {
      return res.status(404).json({
        status: "error",
        error: {
          code: "NOT_FOUND",
          message:
            "No draft reading schedule found with that id — it may already be published.",
        },
      });
    }

    return res.status(200).json({ status: "success", data: schedule });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// PATCH /reading-schedule/:id/publish
export const publish = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;
    const role = req.user?.role;

    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    if (!isLeader(role)) {
      return res.status(403).json({
        status: "error",
        error: {
          code: "FORBIDDEN",
          message: "Only club leaders can publish a reading schedule.",
        },
      });
    }

    const schedule = await publishReadingSchedule(
      clubId,
      req.params.id as string,
    );

    if (!schedule) {
      return res.status(404).json({
        status: "error",
        error: {
          code: "NOT_FOUND",
          message: "No draft reading schedule found with that id.",
        },
      });
    }

    // Only a draft can be published, so this fires once per week.
    await notify(
      clubId,
      await readerIds(clubId),
      "WEEK_PUBLISHED",
      `📖 New reading week is live: ${schedule.title}`,
      "/home",
    );

    return res.status(200).json({ status: "success", data: schedule });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};

// PATCH /reading-schedule/:id/close
export const close = async (req: AuthRequest, res: Response) => {
  try {
    const clubId = req.user?.clubId;
    const role = req.user?.role;

    if (!clubId) {
      return res.status(401).json({
        status: "error",
        error: { code: "UNAUTHENTICATED", message: "You must be logged in." },
      });
    }

    if (!isLeader(role)) {
      return res.status(403).json({
        status: "error",
        error: {
          code: "FORBIDDEN",
          message: "Only club leaders can close a reading schedule.",
        },
      });
    }

    const schedule = await closeReadingSchedule(
      clubId,
      req.params.id as string,
    );

    if (!schedule) {
      return res.status(404).json({
        status: "error",
        error: {
          code: "NOT_FOUND",
          message: "No published reading schedule found with that id.",
        },
      });
    }

    return res.status(200).json({ status: "success", data: schedule });
  } catch (error) {
    console.error(`An internal server error occurred: ${error}`);
    return res.status(500).json({
      status: "error",
      error: { code: "SERVER_ERROR", message: "Server error" },
    });
  }
};
