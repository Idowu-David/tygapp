import { Response } from "express";
import { z } from "zod";
import { AuthRequest } from "../types";
import { AppError, sendError } from "../utils/AppError";
import { MAX_TAKEAWAY_CHARS, TAKEAWAY_COUNT } from "../utils/scoring";
import {
  getMySubmission,
  listPendingSubmissions,
  reviewSubmission,
  submitReview,
} from "../services/submission.service";

// Request body schemas. clubId and userId never come from the body — they
// come from req.user (the verified JWT).
const submitSchema = z
  .object({
    scheduleId: z.string().min(1),
    takeaways: z
      .array(z.string().max(MAX_TAKEAWAY_CHARS))
      .length(TAKEAWAY_COUNT),
    applyText: z.string().max(MAX_TAKEAWAY_CHARS).optional(),
  })
  .strict();

const reviewSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve") }).strict(),
  z
    .object({
      action: z.literal("remove"),
      takeawayIndex: z.number().int().min(0).max(TAKEAWAY_COUNT - 1),
      reason: z.string().trim().min(3, "A reason is required"),
    })
    .strict(),
  z
    .object({
      action: z.literal("star"),
      takeawayIndex: z.number().int().min(0).max(TAKEAWAY_COUNT - 1),
    })
    .strict(),
]);

function validationError(error: z.ZodError) {
  const first = error.issues[0];
  const where = first?.path.length ? `${first.path.join(".")}: ` : "";
  return new AppError(
    "VALIDATION_ERROR",
    `${where}${first?.message ?? "Invalid request"}`,
    400,
  );
}

function requireUser(req: AuthRequest) {
  if (!req.user?.id || !req.user?.clubId) {
    throw new AppError("UNAUTHENTICATED", "You must be logged in.", 401);
  }
  return req.user;
}

// POST /submissions
export const submit = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    // Admins run the club and are left off the leaderboard, so they don't
    // submit reviews (any points they earned would be invisible anyway).
    if (user.role === "admin") {
      throw new AppError("FORBIDDEN", "Admins don't submit reviews.", 403);
    }
    const parsed = submitSchema.safeParse(req.body);
    if (!parsed.success) throw validationError(parsed.error);

    const result = await submitReview({
      clubId: user.clubId,
      userId: user.id,
      ...parsed.data,
    });

    return res.status(201).json({
      status: "success",
      message: "Review submitted",
      data: {
        submission: result.submission,
        breakdown: result.breakdown,
        totalPoints: result.totalPoints,
      },
    });
  } catch (err) {
    return sendError(res, err);
  }
};

// GET /submissions/schedule/:scheduleId  (the caller's own submission)
export const getMine = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const submission = await getMySubmission(
      user.clubId,
      user.id,
      req.params.scheduleId as string,
    );

    if (!submission) {
      throw new AppError(
        "NOT_FOUND",
        "You haven't submitted a review for this week yet.",
        404,
      );
    }

    return res.status(200).json({ status: "success", data: submission });
  } catch (err) {
    return sendError(res, err);
  }
};

// GET /submissions/pending  (leaders: flagged submissions awaiting review)
export const getPending = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const submissions = await listPendingSubmissions(user.clubId);

    return res.status(200).json({
      status: "success",
      data: submissions,
      count: submissions.length,
    });
  } catch (err) {
    return sendError(res, err);
  }
};

// POST /submissions/:id/review  (leaders: approve / remove points / star)
export const review = async (req: AuthRequest, res: Response) => {
  try {
    const user = requireUser(req);
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) throw validationError(parsed.error);

    const submission = await reviewSubmission({
      clubId: user.clubId,
      reviewerId: user.id,
      submissionId: req.params.id as string,
      review: parsed.data,
    });

    return res.status(200).json({ status: "success", data: submission });
  } catch (err) {
    return sendError(res, err);
  }
};
