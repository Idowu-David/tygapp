import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

// A setting left blank (SMTP_USER=) counts as not set.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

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
  // Just the address (you@gmail.com), never "Name <you@gmail.com>": Gmail
  // rejects anything else as a bad login (535 BadCredentials).
  SMTP_USER: optional(
    z.email("SMTP_USER must be just the Gmail address, e.g. yourclub@gmail.com"),
  ),
  SMTP_PASS: optional(z.string()),
  // Display name + address on outgoing mail; defaults to SMTP_USER.
  MAIL_FROM: optional(z.string()),
  // Phone/desktop push notifications (Web Push). Generate a pair once with
  //   npx web-push generate-vapid-keys
  // and give the PUBLIC key to the frontend as NEXT_PUBLIC_VAPID_PUBLIC_KEY.
  // Missing keys = push is off; the in-app bell still works.
  VAPID_PUBLIC_KEY: optional(z.string()),
  VAPID_PRIVATE_KEY: optional(z.string()),
  // Who push services can contact about this sender: "mailto:you@x.com".
  VAPID_SUBJECT: optional(z.string()),
  // Shared secret the daily scheduler sends to POST /api/cron/reminders.
  // Missing = that endpoint refuses every call.
  CRON_SECRET: optional(z.string()),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
