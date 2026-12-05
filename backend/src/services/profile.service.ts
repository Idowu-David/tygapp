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
  const existing = await UserStat.findOne({ userId });
  if (existing) return existing;

  return await UserStat.create({ userId, clubId });
};

export const getAllTeams = async () => {
  return await Team.find();
};
