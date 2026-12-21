import { Types, isValidObjectId } from "mongoose";
import { Submission } from "../models/Submissions";
import ReadingSchedule, { IReadingSchedule } from "../models/ReadingSchedule";
import { Club } from "../models/Club";
import UserStat from "../models/UserStat";
import { PointCode } from "../models/PointsLog";
import { AppError } from "../utils/AppError";
import { scoreReview, words } from "../utils/scoring";
import {
  awardPoints,
  POINTS,
  STREAK_BONUS_MIN_WEEKS,
} from "./points.service";
import { notify } from "./notification.service";

type Id = Types.ObjectId | string;

const notFound = () =>
  new AppError("NOT_FOUND", "Reading schedule not found", 404);

// ---------------------------------------------------------------------------
// Streaks
// ---------------------------------------------------------------------------

// A streak is consecutive weeks with an on-time submission. When a member
// submits on time, look at the club's previous week: if they submitted on
// time for that one too, the streak continues; otherwise it restarts at 1.
//
// Known limit: a missed week only resets the streak the next time the member
// submits. Resetting it the moment a week closes needs the week-close job.
async function updateStreak(
  clubId: Id,
  userId: Id,
  schedule: { _id: Types.ObjectId; startDay: Date },
): Promise<number> {
  const previous = await ReadingSchedule.findOne({
    clubId,
    status: { $ne: "draft" },
    startDay: { $lt: schedule.startDay },
  })
    .sort({ startDay: -1 })
    .select("_id");

  const continued =
    !!previous &&
    !!(await Submission.exists({
      userId,
      scheduleId: previous._id,
      onTime: true,
    }));

  const stat = await UserStat.findOne({ userId, clubId }).select("weeklyStreak");
  return continued ? (stat?.weeklyStreak ?? 0) + 1 : 1;
}

// ---------------------------------------------------------------------------
// Member: submit a weekly review
// ---------------------------------------------------------------------------

export interface BreakdownLine {
  code: PointCode;
  count: number;
  points: number;
}

export async function submitReview(input: {
  clubId: Id;
  userId: string;
  scheduleId: string;
  takeaways: string[];
  applyText?: string;
}) {
  const { clubId, userId, scheduleId } = input;

  if (!isValidObjectId(scheduleId)) throw notFound();

  const schedule = await ReadingSchedule.findOne({
    _id: scheduleId,
    clubId,
  }).populate<{ chapterIds: { title: string }[] }>("chapterIds", "title");

  if (!schedule || schedule.status === "draft") throw notFound();
  if (schedule.status === "closed") {
    throw new AppError(
      "WEEK_CLOSED",
      "This week has been closed, so reviews can no longer be submitted.",
      409,
    );
  }

  if (await Submission.exists({ userId, scheduleId })) {
    throw new AppError(
      "CONFLICT",
      "You've already submitted a review for this week.",
      409,
    );
  }

  const club = await Club.findById(clubId).select("settings.minReflectionWords");
  const minWords = club?.settings?.minReflectionWords ?? 10;

  // Other members' takeaways for the same week, for the copy check.
  const peers = await Submission.find({
    clubId,
    scheduleId,
    userId: { $ne: userId },
  })
    .select("takeaways.text")
    .lean();

  const scored = scoreReview({
    takeaways: input.takeaways,
    applyText: input.applyText,
    minWords,
    chapterTitles: schedule.chapterIds.map((c) => c.title).filter(Boolean),
    peerTakeaways: peers.flatMap((p) => p.takeaways.map((t) => words(t.text))),
  });

  const now = new Date();
  const onTime = now <= schedule.deadline;

  let submission;
  try {
    submission = await Submission.create({
      clubId,
      userId,
      scheduleId,
      weekKey: schedule.weekKey,
      takeaways: scored.takeaways,
      applyText: input.applyText?.trim() || undefined,
      submittedAt: now,
      onTime,
      reviewStatus: scored.takeaways.some((t) => t.flagged)
        ? "needs_review"
        : "auto_approved",
    });
  } catch (err: any) {
    // Two submits racing each other: the unique index catches the second.
    if (err?.code === 11000) {
      throw new AppError(
        "CONFLICT",
        "You've already submitted a review for this week.",
        409,
      );
    }
    throw err;
  }

  const subId = submission._id.toString();
  const base = {
    clubId,
    userId,
    weekKey: schedule.weekKey,
    refType: "submission" as const,
    refId: submission._id,
    createdBy: "system" as const,
  };
  const breakdown: BreakdownLine[] = [];

  // 2 points per valid takeaway (max 5 per week, since there are exactly 5
  // and only one submission per week).
  let takeawayPoints = 0;
  let takeawayCount = 0;
  for (const [i, t] of scored.takeaways.entries()) {
    if (!t.valid) continue;
    const pts = await awardPoints({
      ...base,
      code: "TAKEAWAY",
      points: POINTS.TAKEAWAY,
      idempotencyKey: `TAKEAWAY:${subId}:${i}`,
    });
    if (pts) {
      takeawayPoints += pts;
      takeawayCount++;
    }
  }
  if (takeawayCount)
    breakdown.push({ code: "TAKEAWAY", count: takeawayCount, points: takeawayPoints });

  if (scored.applyValid) {
    const pts = await awardPoints({
      ...base,
      code: "APPLY",
      points: POINTS.APPLY,
      idempotencyKey: `APPLY:${subId}`,
    });
    if (pts) breakdown.push({ code: "APPLY", count: 1, points: pts });
  }

  // Streaks only count on-time submissions (spec 5.1); a late one leaves the
  // streak as it was.
  const streakUpdate: Record<string, unknown> = {};
  if (onTime) {
    const streak = await updateStreak(clubId, userId, schedule);
    streakUpdate.$set = { weeklyStreak: streak, lastSubmission: now };
    streakUpdate.$max = { bestStreak: streak };

    if (streak >= STREAK_BONUS_MIN_WEEKS) {
      const pts = await awardPoints({
        ...base,
        code: "STREAK_BONUS",
        points: POINTS.STREAK_BONUS,
        idempotencyKey: `STREAK_BONUS:${userId}:${schedule._id}`,
      });
      if (pts) breakdown.push({ code: "STREAK_BONUS", count: 1, points: pts });
    }
  } else {
    streakUpdate.$set = { lastSubmission: now };
  }

  await UserStat.updateOne(
    { userId, clubId },
    { ...streakUpdate, $inc: { chaptersSubmitted: 1 } },
    { upsert: true },
  );

  const totalPoints = breakdown.reduce((sum, b) => sum + b.points, 0);
  submission.pointsAwarded = totalPoints;
  await submission.save();

  return { submission, breakdown, totalPoints };
}

// ---------------------------------------------------------------------------
// Member: read your own submission for a week
// ---------------------------------------------------------------------------

export async function getMySubmission(
  clubId: Id,
  userId: Id,
  scheduleId: string,
) {
  if (!isValidObjectId(scheduleId)) return null;
  return Submission.findOne({ clubId, userId, scheduleId });
}

// ---------------------------------------------------------------------------
// Leader: review queue
// ---------------------------------------------------------------------------

// Every submission waits here until a leader or admin taps Done (approve)
// or removes a takeaway, not only the flagged ones. Points are already
// awarded at submit; review only takes them back if something isn't okay.
// "auto_approved" means it passed the automatic checks but no person has
// looked at it yet, so it's still in the queue.
export async function listPendingSubmissions(clubId: Id) {
  return Submission.find({
    clubId,
    reviewStatus: { $in: ["needs_review", "auto_approved"] },
  })
    // Flagged ("needs_review") first, then oldest first.
    .sort({ reviewStatus: -1, submittedAt: 1 })
    .populate("userId", "firstName lastName")
    .populate<{ scheduleId: Pick<IReadingSchedule, "title" | "weekKey"> }>(
      "scheduleId",
      "title weekKey",
    );
}

export type ReviewAction =
  | { action: "approve" }
  | { action: "remove"; takeawayIndex: number; reason: string }
  | { action: "star"; takeawayIndex: number };

export async function reviewSubmission(input: {
  clubId: Id;
  reviewerId: string;
  submissionId: string;
  review: ReviewAction;
}) {
  const { clubId, reviewerId, submissionId, review } = input;

  if (!isValidObjectId(submissionId)) {
    throw new AppError("NOT_FOUND", "Submission not found", 404);
  }

  const submission = await Submission.findOne({ _id: submissionId, clubId });
  if (!submission) throw new AppError("NOT_FOUND", "Submission not found", 404);

  if (submission.userId.toString() === reviewerId) {
    throw new AppError(
      "FORBIDDEN",
      "You can't review your own submission.",
      403,
    );
  }

  const base = {
    clubId,
    userId: submission.userId,
    weekKey: submission.weekKey,
    refType: "submission" as const,
    refId: submission._id,
    createdBy: reviewerId,
  };
  const subId = submission._id.toString();

  if (review.action === "approve") {
    // Keep "adjusted" if a leader already changed points on it.
    if (submission.reviewStatus !== "adjusted") submission.reviewStatus = "approved";
  } else {
    const t = submission.takeaways[review.takeawayIndex];
    if (!t) {
      throw new AppError("VALIDATION_ERROR", "No takeaway at that index", 400);
    }
    if (!t.valid || t.removed) {
      throw new AppError(
        "CONFLICT",
        "That takeaway isn't currently earning points.",
        409,
      );
    }

    if (review.action === "remove") {
      // Never edit the ledger: removal is a new, negative row (spec 9.7).
      const pts = await awardPoints({
        ...base,
        code: "ADJUSTMENT",
        points: -POINTS.TAKEAWAY,
        idempotencyKey: `REMOVE:${subId}:${review.takeawayIndex}`,
        reason: review.reason,
      });
      t.removed = true;
      submission.pointsAwarded += pts;
      submission.reviewStatus = "adjusted";
      await notify(
        clubId,
        [submission.userId],
        "TAKEAWAY_REMOVED",
        `A leader removed one of your takeaways for ${submission.weekKey}: "${review.reason}"`,
        "/review",
      );
    } else {
      if (t.starBonus) {
        throw new AppError("CONFLICT", "That takeaway already has a star.", 409);
      }
      const pts = await awardPoints({
        ...base,
        code: "STAR_BONUS",
        points: POINTS.STAR_BONUS,
        idempotencyKey: `STAR:${subId}:${review.takeawayIndex}`,
      });
      t.starBonus = true;
      submission.pointsAwarded += pts;
      await notify(
        clubId,
        [submission.userId],
        "TAKEAWAY_STARRED",
        `⭐ A leader starred one of your takeaways! +${POINTS.STAR_BONUS} pt`,
        "/review",
      );
    }
  }

  submission.reviewedBy = new Types.ObjectId(reviewerId);
  submission.reviewedAt = new Date();
  await submission.save();

  return submission;
}
