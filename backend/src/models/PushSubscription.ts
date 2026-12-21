import { Schema, model, Types } from "mongoose";

// One row per device (browser) that said yes to push notifications. A person
// can have several (phone + laptop). The endpoint is the device's private
// push address, so it is unique: if someone else logs in on the same device
// and turns notifications on, the row moves to them.
export interface IPushSubscription {
  userId: Types.ObjectId;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: Date;
}

const pushSubscriptionSchema = new Schema<IPushSubscription>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const PushSubscription = model<IPushSubscription>(
  "PushSubscription",
  pushSubscriptionSchema,
);
