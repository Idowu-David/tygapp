import crypto from "crypto";
import User from "../models/User";
import { Types } from 'mongoose';

export const checkUserExists = async (email: string) => {
  return await User.findOne({ email });
};

export const checkUserDataExists = async (email: string) => {
  return User.findOne({ email }).select("+passwordHash");
};

export const addNewUser = async (
  firstName: string,
  lastName: string,
  email: string,
  passwordHash: string,
  avatarColor: string,
  clubId: Types.ObjectId,
  nickname?: string,
) => {
  return User.create({
    firstName,
    lastName,
    email,
    passwordHash,
    avatarColor,
    clubId,
    nickname,
  });
};

export const getUserByID = async (id: string) => {
  return await User.findById(id);
};


// Only a SHA-256 hash of the reset token is stored, so someone who can read
// the database still can't use a pending reset link.
export const hashResetToken = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

export const getUserResetToken = async (token: string) => {
  return await User.findOne({
    resetPasswordToken: hashResetToken(token),
  }).select("+resetPasswordToken +resetPasswordTokenExpiry");
};