import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.string().default("5000"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  // Every login cookie is signed with this; refuse to boot without it.
  JWT_SECRET: z.string().min(1, "JWT_SECRET is required"),
  // The frontend's origin, allowed by CORS (Express) and Socket.IO alike.
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  // Gmail SMTP for password-reset emails. SMTP_PASS is a Google *app
  // password* (16 characters), not the account password. Both optional: when
  // missing, reset links are printed to the server console instead (dev only).
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  // Display name + address on outgoing mail; defaults to SMTP_USER.
  MAIL_FROM: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
