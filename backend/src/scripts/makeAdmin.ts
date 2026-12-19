// src/scripts/makeAdmin.ts
//
// Run with: npm run make:admin -- someone@example.com
//
// Turns an existing account into an admin. The app deliberately has no way
// to grant admin (see member.service.ts), so the first admin of a new
// database is made here: sign up on the site with the club code first,
// then run this with that email. Admins don't read or rank, so the
// account is also taken out of any team.

import mongoose from "mongoose";
import { env } from "../config/env";
import User from "../models/User";

async function makeAdmin() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run make:admin -- someone@example.com");
    process.exit(1);
  }

  await mongoose.connect(env.MONGODB_URI);
  const host = mongoose.connection.host;

  const user = await User.findOne({ email });
  if (!user) {
    console.error(
      `No account with email ${email} on ${host}. Sign up on the site first, then run this again.`,
    );
    await mongoose.disconnect();
    process.exit(1);
  }

  if (user.role === "admin") {
    console.log(`${user.firstName} ${user.lastName} is already an admin (${host}).`);
  } else {
    user.role = "admin";
    user.teamId = null;
    await user.save();
    console.log(`${user.firstName} ${user.lastName} (${email}) is now an admin on ${host}.`);
  }

  await mongoose.disconnect();
}

makeAdmin().catch((err) => {
  console.error("make:admin failed:", err);
  process.exit(1);
});
