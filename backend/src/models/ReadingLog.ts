// src/models/ReadingLog.ts
//
// Tracks ONE user's reading progress against ONE ReadingSchedule (the
// weekly assignment). ReadingSchedule itself is club-wide — this is the
// piece that was missing: nothing previously recorded who had read what.
import { Schema, model, Types, Document } from "mongoose";

export type ReadingLogStatus = "not_started" | "reading" | "finished";

export interface IReadingLog extends Document {
  userId: Types.ObjectId;
  scheduleId: Types.ObjectId; // the ReadingSchedule this log tracks
  clubId: Types.ObjectId; // denormalized for convenient querying/isolation
  status: ReadingLogStatus;
  percent: number; // 0-100, derived from dailyReads
  dailyReads: boolean[]; // 7 entries, Monday = index 0 ... Sunday = index 6
  createdAt: Date;
  updatedAt: Date;
}

const readingLogSchema = new Schema<IReadingLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    scheduleId: {
      type: Schema.Types.ObjectId,
      ref: "ReadingSchedule",
      required: true,
    },
    clubId: { type: Schema.Types.ObjectId, ref: "Club", required: true },
    status: {
      type: String,
      enum: ["not_started", "reading", "finished"],
      default: "not_started",
    },
    percent: { type: Number, default: 0, min: 0, max: 100 },
    dailyReads: {
      type: [Boolean],
      default: () => [false, false, false, false, false, false, false],
    },
  },
  { timestamps: true },
);

// One log per user per week's assignment — never two.
readingLogSchema.index({ userId: 1, scheduleId: 1 }, { unique: true });

const ReadingLog = model<IReadingLog>("ReadingLog", readingLogSchema);
export default ReadingLog;
