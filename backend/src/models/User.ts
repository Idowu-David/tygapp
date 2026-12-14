import mongoose, { Schema } from "mongoose";
import { Types } from 'mongoose';

export interface IUser {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
  nickname?: string;
  role: "admin" | "user" | "leader";
  googleId?: string;
  status: "active" | "muted" | "deactivated";
  clubId: Types.ObjectId;
  avatarColor: string;
  teamId?: Types.ObjectId | null;
  resetPasswordToken?: string;
  resetPasswordTokenExpiry?: Date;
  passwordChangedAt?: Date;
}

const userSchema = new mongoose.Schema<IUser>(
  {
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true },
    nickname: { type: String, required: false },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["admin", "leader", "user"], default: "user" },
    googleId: { type: String, select: false },
    clubId: {
      type: Schema.Types.ObjectId,
      ref: "Club",
      required: true,
      index: true,
    },
    // Set by an admin on the Team grouping page; null = not in a team.
    // Admins are never placed in a team (they don't read in the club).
    teamId: { type: Schema.Types.ObjectId, ref: "Team", default: null, index: true },
    status: {
      type: String,
      enum: ["active", "muted", "deactivated"],
      default: "active",
    },
    resetPasswordToken: {
      type: String,
      select: false,
    },
    resetPasswordTokenExpiry: {
      type: Date,
      select: false,
    },
    // Login tokens issued before this are rejected (see authenticate), so a
    // password reset signs the account out everywhere.
    passwordChangedAt: Date,
  },
  { timestamps: true },
);

const User = mongoose.model("User", userSchema);

export default User;
