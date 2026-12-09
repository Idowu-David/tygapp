import { Schema, model, Types } from "mongoose";

export const REPORT_REASONS = [
  "off_topic",
  "bullying",
  "inappropriate",
  "spam",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

// A member flagging a chat message for leaders to look at (spec 9.12).
export interface IReport {
  clubId: Types.ObjectId;
  messageId: Types.ObjectId;
  reporterId: Types.ObjectId;
  reason: ReportReason;
  note?: string;
  status: "open" | "actioned" | "dismissed";
  handledBy?: Types.ObjectId;
  action?: "deleted" | "none";
  createdAt: Date;
  updatedAt: Date;
}

const reportSchema = new Schema<IReport>(
  {
    clubId: { type: Schema.Types.ObjectId, ref: "Club", required: true },
    messageId: { type: Schema.Types.ObjectId, ref: "Message", required: true },
    reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    note: { type: String, maxlength: 300 },
    status: {
      type: String,
      enum: ["open", "actioned", "dismissed"],
      default: "open",
    },
    handledBy: { type: Schema.Types.ObjectId, ref: "User" },
    action: { type: String, enum: ["deleted", "none"] },
  },
  { timestamps: true },
);

// One report per member per message, so a single person can't pile on.
reportSchema.index({ messageId: 1, reporterId: 1 }, { unique: true });
reportSchema.index({ clubId: 1, status: 1, createdAt: -1 });

export const Report = model<IReport>("Report", reportSchema);
