import { Schema, model, Types } from "mongoose";

// One chat message in a group room. There are no private messages by design:
// roomId is either "general" (the whole club) or "week-<scheduleId>" (the
// room for one reading week).
export interface IMessage {
  clubId: Types.ObjectId;
  roomId: string;
  userId: Types.ObjectId;
  text: string;
  deleted: boolean; // soft delete: the row stays for moderation history
  deletedBy?: Types.ObjectId;
  reportedCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export const MAX_MESSAGE_CHARS = 500;

const messageSchema = new Schema<IMessage>(
  {
    clubId: { type: Schema.Types.ObjectId, ref: "Club", required: true },
    roomId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, maxlength: MAX_MESSAGE_CHARS },
    deleted: { type: Boolean, default: false },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reportedCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// History is paged newest-first by _id within a club's room (spec 9.11).
messageSchema.index({ clubId: 1, roomId: 1, _id: -1 });
// For the one-message-per-second rate limit.
messageSchema.index({ userId: 1, createdAt: -1 });

export const Message = model<IMessage>("Message", messageSchema);
