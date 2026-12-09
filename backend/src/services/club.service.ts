import { Club, IClub } from "../models/Club";
import { Types } from "mongoose";

export interface ISettings {
  timezone: string;
  minReflectionWords: number;
  requireGuardianConsentUnder18: boolean;
  pauseWeeksPerTerm?: number;
  currentBookId?: Types.ObjectId;
}

export const newClub = async (
  name: string,
  settings: ISettings,
  joinCode: string,
  joinCodeExpiresAt?: Date,
) => {
  return await Club.create({
    name,
    joinCode,
    joinCodeExpiresAt,
    settings,
  });
};

// Must be findById, not findOne(clubId): req.user.clubId comes out of the
// decoded JWT as a *string*, and Mongoose turns findOne("<string>") into the
// empty filter {} — which silently returns the first club in the database.
export const findClub = async (clubId: Types.ObjectId | string) => {
  return await Club.findById(clubId);
};

export const getClubId = async (joinCode: string) => {
  return await Club.findOne({ joinCode }).select("_id").lean();
};

// Scoped by the caller's clubId (from req.user), never by a join code.
export const updateClub = async (
  clubId: Types.ObjectId | string,
  updates: Record<string, unknown>,
) => {
  return await Club.findByIdAndUpdate(
    clubId,
    { $set: updates },
    { returnDocument: "after", runValidators: true },
  );
};
