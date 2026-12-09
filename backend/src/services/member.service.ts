import { Types } from "mongoose";
import User from "../models/User";
import UserStat from "../models/UserStat";
import { AppError } from "../utils/AppError";

type Role = "user" | "leader" | "admin";
type Status = "active" | "muted" | "deactivated";

export type Actor = { id: string; role: Role; clubId: Types.ObjectId | string };

export type MemberDTO = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null; // admins only: leaders don't need members' emails
  role: Role;
  status: Status;
  joinedAt: string;
  totalPoints: number;
  weeklyStreak: number;
  isMe: boolean;
};

const notFound = () => new AppError("NOT_FOUND", "Member not found.", 404);

// Everyone in the actor's club, with their points and streak.
// Admins come first, then leaders, then members, each alphabetically.
export async function listMembers(actor: Actor): Promise<MemberDTO[]> {
  const clubId = new Types.ObjectId(String(actor.clubId));
  const [users, stats] = await Promise.all([
    User.find({ clubId })
      .select("firstName lastName email role status createdAt")
      .lean(),
    UserStat.find({ clubId }).select("userId totalPoints weeklyStreak").lean(),
  ]);

  const statFor = new Map(stats.map((s) => [String(s.userId), s]));
  const order: Record<Role, number> = { admin: 0, leader: 1, user: 2 };

  return users
    .map((u) => {
      const s = statFor.get(String(u._id));
      return {
        id: String(u._id),
        firstName: u.firstName,
        lastName: u.lastName,
        email: actor.role === "admin" ? u.email : null,
        role: u.role as Role,
        status: u.status as Status,
        joinedAt: (u as { createdAt?: Date }).createdAt?.toISOString() ?? "",
        totalPoints: s?.totalPoints ?? 0,
        weeklyStreak: s?.weeklyStreak ?? 0,
        isMe: String(u._id) === actor.id,
      };
    })
    .sort(
      (a, b) =>
        order[a.role] - order[b.role] ||
        a.firstName.localeCompare(b.firstName) ||
        a.lastName.localeCompare(b.lastName),
    );
}

// Loads the target and applies the rules every change shares:
// same club, never yourself, never an admin.
async function loadTarget(actor: Actor, memberId: string) {
  if (!Types.ObjectId.isValid(memberId)) throw notFound();
  const target = await User.findOne({ _id: memberId, clubId: actor.clubId });
  if (!target) throw notFound();
  if (String(target._id) === actor.id) {
    throw new AppError("FORBIDDEN", "You can't change your own account here.", 403);
  }
  if (target.role === "admin") {
    throw new AppError("FORBIDDEN", "Admins can't be changed here.", 403);
  }
  return target;
}

// Mute/unmute: leaders and admins, but a leader may only act on plain
// members (not other leaders). Deactivate/reactivate: admins only.
export async function setMemberStatus(
  actor: Actor,
  memberId: string,
  status: Status,
) {
  const target = await loadTarget(actor, memberId);
  const current = target.status as Status;

  if (actor.role !== "admin") {
    if (target.role !== "user") {
      throw new AppError("FORBIDDEN", "Only an admin can change a leader.", 403);
    }
    if (status === "deactivated" || current === "deactivated") {
      throw new AppError(
        "FORBIDDEN",
        "Only an admin can deactivate or reactivate an account.",
        403,
      );
    }
  }

  if (current === status) return { member: target, changed: false };

  target.status = status;
  await target.save();
  return { member: target, changed: true };
}

// Admins only (enforced by the route). Admin can't be granted here: that
// stays a deliberate database change.
export async function setMemberRole(
  actor: Actor,
  memberId: string,
  role: "user" | "leader",
) {
  const target = await loadTarget(actor, memberId);
  if (target.role === role) return { member: target, changed: false };
  target.role = role;
  await target.save();
  return { member: target, changed: true };
}
