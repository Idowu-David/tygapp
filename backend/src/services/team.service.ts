import { Types } from "mongoose";
import { Team } from "../models/Team";
import User from "../models/User";
import UserStat from "../models/UserStat";
import { AppError } from "../utils/AppError";
import { notify } from "./notification.service";
import { emitToClub } from "../realtime/socket";

type Id = Types.ObjectId | string;

// Every club starts with these. Admins can rename them and change colours;
// raising the count later means adding entries here (existing clubs pick
// up the new ones the next time an admin opens Team grouping).
export const DEFAULT_TEAMS = [
  { name: "Blue", teamColor: "#2E7DD7" },
  { name: "Coral", teamColor: "#E8604C" },
  { name: "Purple", teamColor: "#8B5CC8" },
  { name: "Green", teamColor: "#2E9E6B" },
  { name: "Gold", teamColor: "#D98A1F" },
];

export type TeamMemberDTO = {
  id: string;
  firstName: string;
  lastName: string;
  role: "user" | "leader";
  status: "active" | "muted";
  totalPoints: number;
};

export type TeamDTO = {
  id: string;
  name: string;
  color: string;
  points: number;
  members: TeamMemberDTO[];
};

const oid = (id: Id) => new Types.ObjectId(String(id));

// Creates whichever default teams the club is short of. Safe to call on
// every request: once the club has enough teams it's a single count query,
// and the unique (clubId, name) index absorbs a race between two calls.
export async function ensureTeams(clubId: Id) {
  const existing = await Team.find({ clubId }).select("name").lean();
  if (existing.length >= DEFAULT_TEAMS.length) return;
  const taken = new Set(existing.map((t) => t.name.toLowerCase()));
  const missing = DEFAULT_TEAMS.filter((t) => !taken.has(t.name.toLowerCase()))
    .slice(0, DEFAULT_TEAMS.length - existing.length)
    .map((t) => ({ ...t, clubId }));
  try {
    await Team.insertMany(missing, { ordered: false });
  } catch (err: any) {
    if (err?.code !== 11000) throw err;
  }
}

// Readers in the club: everyone except admins and deactivated accounts.
async function loadReaders(clubId: Types.ObjectId) {
  const [users, stats] = await Promise.all([
    User.find({ clubId, role: { $ne: "admin" }, status: { $ne: "deactivated" } })
      .select("firstName lastName role status teamId")
      .lean(),
    UserStat.find({ clubId }).select("userId totalPoints").lean(),
  ]);
  const points = new Map(stats.map((s) => [String(s.userId), s.totalPoints]));
  return users.map((u) => ({
    teamId: u.teamId ? String(u.teamId) : null,
    member: {
      id: String(u._id),
      firstName: u.firstName,
      lastName: u.lastName,
      role: u.role as TeamMemberDTO["role"],
      status: u.status as TeamMemberDTO["status"],
      totalPoints: points.get(String(u._id)) ?? 0,
    },
  }));
}

const byName = (a: TeamMemberDTO, b: TeamMemberDTO) =>
  a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName);

// Admin view: every team with its members, plus everyone not in a team.
export async function listTeams(clubIdInput: Id) {
  const clubId = oid(clubIdInput);
  await ensureTeams(clubId);
  const [teams, readers] = await Promise.all([
    Team.find({ clubId }).sort({ createdAt: 1, _id: 1 }).lean(),
    loadReaders(clubId),
  ]);

  const result: TeamDTO[] = teams.map((t) => ({
    id: String(t._id),
    name: t.name,
    color: t.teamColor,
    points: 0,
    members: [],
  }));
  const byId = new Map(result.map((t) => [t.id, t]));
  const unassigned: TeamMemberDTO[] = [];

  for (const r of readers) {
    const team = r.teamId ? byId.get(r.teamId) : undefined;
    if (team) {
      team.members.push(r.member);
      team.points += r.member.totalPoints;
    } else {
      unassigned.push(r.member);
    }
  }
  for (const t of result) t.members.sort(byName);
  unassigned.sort(byName);

  return { teams: result, unassigned };
}

// A member's own team, for their profile. null if they aren't in one.
export async function getMyTeam(clubIdInput: Id, userId: string) {
  const clubId = oid(clubIdInput);
  const me = await User.findOne({ _id: userId, clubId }).select("teamId").lean();
  if (!me?.teamId) return null;
  const team = await Team.findOne({ _id: me.teamId, clubId }).lean();
  if (!team) return null;

  const readers = (await loadReaders(clubId)).filter(
    (r) => r.teamId === String(team._id),
  );
  const members = readers.map((r) => r.member).sort(byName);
  return {
    id: String(team._id),
    name: team.name,
    color: team.teamColor,
    points: members.reduce((sum, m) => sum + m.totalPoints, 0),
    members: members.map((m) => ({
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      role: m.role,
      totalPoints: m.totalPoints,
      isMe: m.id === userId,
    })),
  };
}

// Admin: put a member in a team, move them, or (teamId null) take them out.
// The member is told; so is everyone already in the team they join.
export async function setMemberTeam(
  clubIdInput: Id,
  memberId: string,
  teamId: string | null,
) {
  const clubId = oid(clubIdInput);
  const notFound = (what: string) =>
    new AppError("NOT_FOUND", `${what} not found.`, 404);

  if (!Types.ObjectId.isValid(memberId)) throw notFound("Member");
  const member = await User.findOne({ _id: memberId, clubId });
  if (!member) throw notFound("Member");
  if (member.role === "admin") {
    throw new AppError("FORBIDDEN", "Admins aren't placed in teams.", 403);
  }
  if (member.status === "deactivated") {
    throw new AppError(
      "FORBIDDEN",
      "Reactivate this account before changing its team.",
      403,
    );
  }

  let team = null;
  if (teamId) {
    if (!Types.ObjectId.isValid(teamId)) throw notFound("Team");
    team = await Team.findOne({ _id: teamId, clubId }).lean();
    if (!team) throw notFound("Team");
  }

  const previousId = member.teamId ? String(member.teamId) : null;
  const nextId = team ? String(team._id) : null;
  if (previousId === nextId) return { teamId: nextId, changed: false };

  const previous = previousId
    ? await Team.findById(previousId).select("name").lean()
    : null;

  member.teamId = team ? team._id : null;
  await member.save();

  if (team) {
    await notify(
      clubId,
      [member._id],
      "TEAM_JOINED",
      previous
        ? `You've moved from ${previous.name} to ${team.name}.`
        : `You've been added to team ${team.name}! 🎉`,
      "/profile",
    );
    const teammates = await User.find({
      clubId,
      teamId: team._id,
      _id: { $ne: member._id },
      status: { $ne: "deactivated" },
    })
      .select("_id")
      .lean();
    const last = (member.lastName ?? "").trim();
    const name = last ? `${member.firstName} ${last[0].toUpperCase()}.` : member.firstName;
    await notify(
      clubId,
      teammates.map((t) => t._id),
      "TEAMMATE_JOINED",
      `${name} joined your team, ${team.name}. Say hi!`,
      "/profile",
    );
  } else if (previous) {
    await notify(
      clubId,
      [member._id],
      "TEAM_LEFT",
      `You're no longer in team ${previous.name}.`,
      "/profile",
    );
  }

  // Team cards (members, team points) refresh on every open profile.
  emitToClub(String(clubId), "teams:changed");

  return { teamId: nextId, changed: true };
}

// Admin: rename a team or change its colour.
export async function updateTeam(
  clubIdInput: Id,
  teamId: string,
  patch: { name?: string; color?: string },
) {
  const clubId = oid(clubIdInput);
  if (!Types.ObjectId.isValid(teamId)) {
    throw new AppError("NOT_FOUND", "Team not found.", 404);
  }
  const set: Record<string, string> = {};
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.color !== undefined) set.teamColor = patch.color;
  try {
    const team = await Team.findOneAndUpdate(
      { _id: teamId, clubId },
      { $set: set },
      { returnDocument: "after" },
    ).lean();
    if (!team) throw new AppError("NOT_FOUND", "Team not found.", 404);
    emitToClub(String(clubId), "teams:changed");
    return { id: String(team._id), name: team.name, color: team.teamColor };
  } catch (err: any) {
    if (err?.code === 11000) {
      throw new AppError("CONFLICT", "Another team already has that name.", 409);
    }
    throw err;
  }
}
