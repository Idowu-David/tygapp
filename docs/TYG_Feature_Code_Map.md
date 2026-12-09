# Feature → Code Map

For each feature: the frontend piece, the backend chain (route → controller → service → model), and the exact function(s) that implement it or that need to be built/fixed. Use this when something's broken and you need to know which function is actually responsible.

## Auth & Session

**What it does:** keeps a user logged in across page loads via a signed JWT in an httpOnly cookie.

| Layer | File | Function |
| --- | --- | --- |
| Frontend state | `context/UserContext.tsx` | fetches `/auth/me` on mount, exposes `useUser()` |
| Frontend request | `lib/apiClient.ts` | `apiRequest()` — must send `credentials: "include"` |
| Route | `auth.routes.ts` | `POST /login`, `POST /register`, `POST /logout`, `GET /me` |
| Gatekeeper | `middlewares/authenticate.ts` | `authenticate` — verifies the cookie's JWT, sets `req.user` |
| Controller | `auth.controller.ts` | `login`, `register`, `logout`, `generateToken` |
| Controller (me) | `profile.controller.ts` | `getMe` |
| Service | `auth.service.ts` | `checkUserDataExists`, `checkUserExists`, `addNewUser` |
| Model | `User.ts` | stores `passwordHash`, `role`, `clubId` |

**If login/session is broken, check in this order:** is the cookie being set (Network tab → response headers)? Is `authenticate` wired on the route? Does `setUser()` get called on the frontend after login?

## Club Join / Registration

**What it does:** creates a new user tied to a club via an invite/join code; optionally collects guardian consent for minors.

| Layer | File | Function |
| --- | --- | --- |
| Frontend page | `app/join/page.tsx` | `handleJoin` — collects name/email/password/joinCode (+ guardian fields) |
| Route | `auth.routes.ts` | `POST /register` |
| Controller | `auth.controller.ts` | `register` |
| Service (club lookup) | `club.service.ts` | `getClubId(joinCode)` |
| Service (user creation) | `auth.service.ts` | `addNewUser` |
| Model | `User.ts` | the document created |

**Known gap:** guardian-consent fields are collected in the UI but never included in the `register` request body — `handleJoin` needs to add them to the POST payload, and `register`/`addNewUser` need a field to actually store them.

## Forgot / Reset Password

**What it does:** lets a user request a reset link by email, then set a new password via a time-limited token.

| Layer | File | Function |
| --- | --- | --- |
| Route | `auth.routes.ts` | `POST /forgot-password`, `PATCH /reset-password` |
| Controller | `auth.controller.ts` | `forgotPassword`, `resetPassword` |
| Service | `auth.service.ts` | `getUserResetToken` |
| Model | `User.ts` | `resetPasswordToken`, `resetPasswordTokenExpiry` |
| Email sending | not built | `sendPasswordResetEmail` is commented out — needs a real mailer (Nodemailer/Resend) |
| Frontend pages | not built | `/forgot-password` and `/reset-password` pages don't exist yet |

Implementation plan: hash the reset token before storing it (SHA-256, same idea as password hashing but faster), build the email service, and build both frontend pages.

## Reading Schedule & Chapters

**What it does:** surfaces which chapters/week the club is currently reading, and lets a user look up past weeks.

| Layer | File | Function |
| --- | --- | --- |
| Route | `chapter.routes.ts` | `GET /current`, `GET /:id`, `GET /history/:bookId` |
| Controller | `chapter.controller.ts` | `getCurrentChapter`, `readingHistory` |
| Service | `chapter.service.ts` | `getReadingSchedule(clubId, weekKey)`, `readingHistory(clubId, bookId)` |
| Model | `ReadingSchedule.ts` | `chapterIds[]`, `weekKey`, `discussionQuestion`, `status`, `startDay`, `deadline`, `closedAt`, `createdBy` |
| Model | `Chapter.ts` / `Book.ts` | the actual text being scheduled |

**Superseded by:** `readingSchedule.controller.ts` + `readingSchedule.service.ts` (built later) — has the real `draft`/`published`/`closed` lifecycle with create/publish/close endpoints and a `getCurrent` that should replace the simpler version above. Don't maintain both paths.

**If the wrong week (or nothing) shows up:** check the route isn't the old malformed `/current:weekKeyQuery` path, and that the request is sending `req.user.clubId` (every reading-schedule query is scoped by club).

## Daily Reading Log & Streaks

**What it does:** tracks which days of the current week a user has read, rolls that into a percent-complete and a status.

| Layer | File | Function |
| --- | --- | --- |
| Route | `chapter.routes.ts` | `GET /:id/reading`, `POST /:id/reading/daily` |
| Controller | `chapter.controller.ts` | `getReadingLog`, `logDailyReading` |
| Service | `readingLog.service.ts` | `getOrCreateReadingLog`, `markDayRead` |
| Model | `ReadingLog.ts` | `status`, `percent`, `dailyReads[7]` — unique per `{userId, scheduleId}` |

**Where streaks live:** the day-by-day data is here, but the rolled-up streak count (`weeklyStreak`/`bestStreak`) lives on `UserStat`, not on `ReadingLog` — something needs to update `UserStat` when a `ReadingLog` is completed for the week. That connection doesn't exist yet.

## Stats & Points

**What it does:** holds each user's points, streaks, and submission count — the numbers behind Home/Profile/Leaderboard.

| Layer | File | Function |
| --- | --- | --- |
| Controller | `profile.controller.ts` | `getMe` (returns `stats` alongside `user`) |
| Service | `profile.service.ts` | `getUserStats(userId, clubId)` — auto-creates on first fetch |
| Model | `UserStat.ts` | `totalPoints`, `weeklyStreak`, `bestStreak`, `chaptersSubmitted`, `lastSubmission` |

**What's missing:** nothing currently *writes* to `totalPoints` or the streak fields after creation — that update is supposed to happen when a submission is approved (see Submission & Scoring below), which doesn't exist yet. Right now every user's stats sit at their defaults forever.

## Profile Page

**What it does:** shows the logged-in user's own info and stats.

| Layer | File | Function |
| --- | --- | --- |
| Frontend page | `app/profile/page.tsx` | reads `user`/`stats` from `useUser()` |
| Backend | same as Auth & Session / Stats above | `getMe` already returns everything this page needs |

**What's missing:** the page itself still renders `MOCK` for team/streak/points/badges instead of the real `stats` object `getMe` already provides — this is a frontend wiring gap, not a backend gap.

## Teams

| Layer | File | Function |
| --- | --- | --- |
| Route | `profile.routes.ts` (mounted at `/api/profile`) | `GET /teams` |
| Controller | `profile.controller.ts` | `getTeams` |
| Service | `profile.service.ts` | `getAllTeams` |
| Model | `Team.ts` | |

**What's missing:** `getAllTeams` returns every team with no club filter — needs `clubId` scoping like everything else. No team-detail or standings endpoint exists yet.

## Submission & Scoring (not built)

**What it should do:** user submits 5 takeaways for a finished week; a club admin approves/rejects; approval awards points.

| Layer | What needs building |
| --- | --- |
| Model | `Submission.ts` (userId, scheduleId, clubId, the 5 takeaways, status) |
| Model | `PointsLog.ts` (an append-only ledger: who got how many points, for what, when) |
| Service | `submission.service.ts` — create, list-pending, approve/reject |
| Controller | `submission.controller.ts` |
| Route | `submission.routes.ts` — `POST /submission`, `GET /submission/:scheduleId`, `GET /submission/pending`, `POST /submission/:id/review` |
| Side effect on approval | write a `PointsLog` entry + bump `UserStat.totalPoints`/streak — this is the missing link from the Stats section above |
| Frontend | `review/page.tsx` needs to call these instead of using `MOCK` |

**This is the single biggest gap in the app** — almost everything downstream (Leaderboard, real stats, Board) depends on this existing first.

## Leaderboard / Board (not built)

**What it should do:** rank users and teams by points/streaks within a club.

| Layer | What needs building |
| --- | --- |
| Service | a query sorting `UserStat.totalPoints` (and a team-aggregate version) by `clubId` |
| Controller | `leaderboard.controller.ts` |
| Route | `GET /leaderboard/individual`, `GET /leaderboard/teams`, `GET /leaderboard/streaks` |
| Frontend | `board/page.tsx` needs to call these instead of `MOCK` |

Depends entirely on Submission & Scoring existing first — there's no real data to rank until points actually move.

## Chat (not built)

**What it should do:** realtime club-room and team-room messaging.

| Layer | What needs building |
| --- | --- |
| Model | `Message.ts` (roomId, senderId, text, createdAt) |
| REST (history) | `GET /chat/:roomId/messages`, `POST /chat/:roomId/messages` |
| Realtime | Socket.IO server attached to the same Express app, with the JWT cookie verified on the socket handshake (same `authenticate` logic, adapted) |
| Frontend | `chat/page.tsx` currently renders two mock rooms with no backend calls at all |

This is why the project uses a standalone Express server instead of Next.js API routes in the first place — Socket.IO needs a long-lived process.
