import dotenv from "dotenv";
dotenv.config();
import { env } from "./config/env";
import { connectDB } from "./config/db";
import app from "./app";

// CORS is configured once, in app.ts, before the routes. The second
// app.use(cors(...)) that used to be here ran after every route had already
// been registered, so it never applied to anything.
const startServer = async () => {
  try {
    await connectDB();

    app.listen(env.PORT, () => {
      console.log(`API running on http://localhost:${env.PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

startServer();
