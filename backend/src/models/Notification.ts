import { Schema, model, Types } from "mongoose";

export type NotificationType =
  | "TEAM_JOINED" // you were put in a team (or moved to another)
  | "TEAM_LEFT" // you were taken out of your team
  | "TEAMMATE_JOINED" // someone new joined your team
  | "TOP_READER" // you're #1 on the all-time leaderboard
  | "TAKEAWAY_STARRED" // a leader starred one of your takeaways
  | "TAKEAWAY_REMOVED" // a leader removed one of your takeaways
  | "WEEK_PUBLISHED" // a new reading week is live
  | "DEADLINE_REMINDER"; // your review for this week is due soon

export const NOTIFICATION_TYPES: NotificationType[] = [
  "TEAM_JOINED",
  "TEAM_LEFT",
  "TEAMMATE_JOINED",
  "TOP_READER",
  "TAKEAWAY_STARRED",
  "TAKEAWAY_REMOVED",
  "WEEK_PUBLISHED",
  "DEADLINE_REMINDER",
];

export interface INotification {
  clubId: Types.ObjectId;
  userId: Types.ObjectId;
  type: NotificationType;
  message: string;
  link?: string; // in-app path to open, e.g. "/profile"
  read: boolean;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    clubId: { type: Schema.Types.ObjectId, ref: "Club", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    message: { type: String, required: true },
    link: String,
    read: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// The bell's two queries: newest for a user, and their unread count.
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, read: 1 });
// Old notifications clean themselves up after 60 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 3600 });

export const Notification = model<INotification>(
  "Notification",
  notificationSchema,
);
