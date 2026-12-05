import express, { Application, Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { requestLogger } from "./middlewares/logger";
import authRoutes from "../src/routes/auth.route";
import chapterRoutes from "../src/routes/chapter.route";
import bookRoutes from "../src/routes/book.route";
import clubRoutes from "../src/routes/club.route";
import profileRoutes from "../src/routes/profile.route";

const app: Application = express();

app.use(
  cors({
    origin: "http://localhost:3000",
    credentials: true,
  }),
);

// ...
app.use(cookieParser()); // <-- add this, before express.json() and routes
app.use(express.json());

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
// app.use("/api/profile", )

export default app;
