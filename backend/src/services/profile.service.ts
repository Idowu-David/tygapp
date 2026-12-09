import { Team } from "../models/Team";
import UserStat from "../models/UserStat";
import { Types } from "mongoose";

// Was `UserStat.findOne({ id })` — `id` isn't a field on this schema at
// all (the real field is `userId`), so this always returned null for every
// user. On top of that, nothing anywhere ever creates a UserStat document
// (registration doesn't), so even with the field fixed this would still
// return null for every user forever. Auto-creating one on first fetch
// (same pattern as ReadingLog) fixes both problems at once.
export const getUserStats = async (
  userId: string,
  clubId: string | Types.ObjectId,
) => {
  const existing = await UserStat.findOne({ userId, clubId });
  if (existing) return existing;

  return await UserStat.create({ userId, clubId });
};

// Scoped to the caller's club — was Team.find(), which returned every club's teams.
export const getAllTeams = async (clubId: string | Types.ObjectId) => {
  return await Team.find({ clubId });
};
