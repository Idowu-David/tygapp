import express, { Application, Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { requestLogger } from "./middlewares/logger";
import authRoutes from "./routes/auth.route";
import chapterRoutes from "./routes/chapter.route";
import bookRoutes from "./routes/book.route";
import clubRoutes from "./routes/club.route";
import profileRoutes from "./routes/profile.route";
import readingScheduleRoutes from "./routes/readingSchedule.route";
import submissionRoutes from "./routes/submission.route";
import leaderboardRoutes from "./routes/leaderboard.route";
import chatRoutes from "./routes/chat.route";
import memberRoutes from "./routes/member.route";
import teamRoutes from "./routes/team.route";
import notificationRoutes from "./routes/notification.route";
import cronRoutes from "./routes/cron.route";
import { env } from "./config/env";

const app: Application = express();

app.use(
  cors({
    origin: env.WEB_ORIGIN,
    credentials: true,
  }),
);

app.use(cookieParser()); // must run before routes so req.cookies.token exists
app.use(express.json());

// Logger middleware
app.use("/api", requestLogger);

app.get("/api/health", (req: Request, res: Response) => {
  res.status(200).json({
    success: "true",
    message: "API is running",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/chapters", chapterRoutes);
app.use("/api/books", bookRoutes);
app.use("/api/clubs", clubRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/reading-schedule", readingScheduleRoutes);
app.use("/api/submissions", submissionRoutes);
app.use("/api/leaderboard", leaderboardRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/members", memberRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/cron", cronRoutes);

export default app;
