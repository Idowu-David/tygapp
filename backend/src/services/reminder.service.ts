import ReadingSchedule from "../models/ReadingSchedule";
import { Submission } from "../models/Submissions";
import { notify, readerIds } from "./notification.service";

const DAY_MS = 24 * 3600 * 1000;

// Called by the daily scheduler (POST /api/cron/reminders). Any published
// week whose deadline is within the next 24 hours gets one reminder, sent
// only to readers who haven't submitted yet. Claiming the week first
// (reminderSentAt) means a second call, or two at once, never double-sends.
export async function sendDeadlineReminders(now = new Date()) {
  const due = await ReadingSchedule.find({
    status: "published",
    deadline: { $gt: now, $lte: new Date(now.getTime() + DAY_MS) },
    reminderSentAt: { $exists: false },
  })
    .select("_id clubId title")
    .lean();

  let reminded = 0;
  for (const week of due) {
    const claimed = await ReadingSchedule.updateOne(
      { _id: week._id, reminderSentAt: { $exists: false } },
      { $set: { reminderSentAt: now } },
    );
    if (claimed.modifiedCount !== 1) continue;

    const [readers, done] = await Promise.all([
      readerIds(week.clubId),
      Submission.distinct("userId", { scheduleId: week._id }),
    ]);
    const submitted = new Set(done.map(String));
    const pending = readers.filter((id) => !submitted.has(String(id)));

    await notify(
      week.clubId,
      pending,
      "DEADLINE_REMINDER",
      `⏰ Your review for ${week.title} is due within 24 hours. Keep your streak going!`,
      "/review",
    );
    reminded += pending.length;
  }
  return { weeks: due.length, reminded };
}
