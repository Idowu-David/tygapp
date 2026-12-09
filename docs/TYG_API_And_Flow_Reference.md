# TYG API Endpoint Reference & App Flow Walkthrough

Every API endpoint TYG needs, grouped by resource, based on the real controllers, services and routes debugged in this project. Each row is tagged with its actual build status so this can double as a punch list.

## Legend

| Tag | Meaning |
| --- | --- |
| ✅ | Built and confirmed working |
| ⚠️ | Built, but has a known bug, gap, or inconsistency |
| ❌ | Not built yet — needed for the app to work |

## Auth — `/auth`

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| POST | /auth/register | None | ✅ | Hashes password, resolves club by joinCode, sets the JWT cookie, returns {id, firstName, lastName, email, role} |
| POST | /auth/login | None | ✅ | Verifies password, sets JWT cookie, returns the same split shape as register (was a single concatenated `name` field — fixed) |
| POST | /auth/logout | Cookie | ✅ | Clears the token cookie |
| GET | /auth/me | Cookie | ✅ | Implemented in profile.controller.ts; returns {user, stats}, auto-creates a UserStat on first fetch |
| POST | /auth/forgot-password | None | ✅ | Generates a reset token + expiry on the user, always returns a generic 200 (email sending is still a TODO — `sendPasswordResetEmail` is stubbed out) |
| PATCH | /auth/reset-password | Reset token (query param) | ✅ | Validates token + expiry, hashes and saves the new password |

## Club — `/club`

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | /club/:id | Cookie | ⚠️ | Error responses still use the old flat `{status, code, message}` shape instead of the nested `{status, error:{code, message}}` envelope every other controller now uses — flagged, not yet fixed |
| GET | /club/mine | Cookie | ⚠️ | Same envelope issue |
| POST | /club | Admin | ❓ | Needed to create a club without hand-seeding; exact route not yet confirmed against club.routes.ts |

Club lookups also happen internally (not as their own endpoints) via `getClubId(joinCode)` during registration and `findClub(clubId)` during login — both already working.

## Teams — `/teams`

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | /teams | Cookie | ✅ | `getAllTeams()` in profile.service.ts — returns every team, not yet scoped to the caller's club |
| GET | /teams/:id | Cookie | ❌ | Team detail (roster, standings) — needed for Board page, currently mock data |
| GET | /teams/standings | Cookie | ❌ | Needed for the leaderboard/board screens |

## Book — `/book`

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | /book/current | Cookie | ⚠️ | Still uses the old flat error envelope — flagged, not yet fixed |
| GET | /book/:id | Cookie | ⚠️ | Same envelope issue |
| POST | /book | Admin | ❓ | Needed to add books without the `seedBook.ts` script; exact route not yet confirmed against book.routes.ts |

## Chapter & Reading Schedule — `/chapter`

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | /chapter/current | Cookie | ✅ | Fixed malformed route `/current:weekKeyQuery` → `/current`; now requires `req.user.clubId` (401 if missing) and passes it into `getReadingSchedule` for tenant isolation |
| GET | /chapter/:id | Cookie | ⚠️ | Still flat error envelope |
| GET | /chapter/history/:bookId | Cookie | ✅ | `readingHistory` fixed to query the real field `bookId` (was querying nonexistent `currentBookId`, always returned empty) |

> Note: a dedicated `readingSchedule.controller.ts`/`readingSchedule.service.ts` was later written with its own lifecycle (`draft` → `published` → `closed`), create/publish/close endpoints, and a `getCurrent` that supersedes the simpler `/chapter/current` above. See the "What changed after this doc" section at the end.

## Reading Log — `/chapter/:id/reading`

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | /chapter/:id/reading | Cookie | ✅ | Calls `getOrCreateReadingLog` — auto-creates a ReadingLog with sane defaults on first fetch instead of returning null/404 |
| POST | /chapter/:id/reading/daily | Cookie | ✅ | `logDailyReading`: computes the day index (Monday = 0) from the server clock, calls `markDayRead`, which updates `dailyReads[]`, recalculates `percent`, and updates `status` (`not_started` / `reading` / `finished`) |

## Profile & Stats — `/auth/me`

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | /auth/me | Cookie | ✅ | Covered above — doubles as the profile endpoint: returns `{user, stats}` |

`getUserStats` was fixed from `UserStat.findOne({id})` (wrong field — always null) to `UserStat.findOne({userId})`, with auto-create via `UserStat.create({userId, clubId})` on first fetch.

## Submission & Scoring — not built yet

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| POST | /submission | Cookie | ❌ | Submit the week's 5 takeaways for a ReadingSchedule — no Submission model/controller/service exists yet |
| GET | /submission/:scheduleId | Cookie | ❌ | Get the caller's own submission for a given week |
| GET | /submission/pending | Club admin | ❌ | List submissions awaiting review |
| POST | /submission/:id/review | Club admin | ❌ | Approve/reject + award points — needs a PointsLog ledger entry on approval |

Review page (`review/page.tsx`) is entirely mock data until these exist. **This is the single biggest gap — almost everything downstream (Leaderboard, real stats, Board) depends on this existing first.**

## Leaderboard — not built yet

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | /leaderboard/individual | Cookie | ❌ | Ranks users by `UserStat.totalPoints` within a club |
| GET | /leaderboard/teams | Cookie | ❌ | Ranks teams by aggregated member points |
| GET | /leaderboard/streaks | Cookie | ❌ | Surfaces `weeklyStreak` / `bestStreak` |

Board page (`board/page.tsx`) is entirely mock data until these exist. All depend on PointsLog/Submission being built first.

## Chat — not built yet

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | /chat/:roomId/messages | Cookie | ❌ | Paginated message history (club room and team room) |
| POST | /chat/:roomId/messages | Cookie | ❌ | Send a message (REST fallback / persistence) |
| WS | socket.io `message:send` / `message:new` | Cookie-based handshake auth | ❌ | Realtime delivery — the reason Express was chosen over Next.js API routes in the first place |

`chat/page.tsx` currently renders two mock rooms (club/team) with no backend behind them.

## Admin & Moderation — not built yet

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| PATCH | /admin/users/:id/role | Club admin | ❌ | Promote/demote a member |
| DELETE | /admin/users/:id | Club admin | ❌ | Remove a member from the club |
| POST | /admin/clubs/:id/reset-week | Club admin | ❌ | Roll over to the next ReadingSchedule — currently only done by re-running seed scripts |

---

# App Flow Walkthrough

Read top to bottom in the order a real user hits it. Each step names the files involved and its status. If something on your screen doesn't match a ✅ step, that's a bug. If it's a ❌ step, that's expected — it hasn't been built yet.

## 1. Sign Up / Join

1. User fills the join form (`join/page.tsx`) — name, email, password, a club `joinCode`, plus guardian-consent fields if under the age threshold.
2. `handleJoin` calls `POST /api/auth/register`.
3. `auth.controller.ts`'s `register`: validates required fields → checks the email isn't already used → resolves the club from `joinCode` via `getClubId` → hashes the password with bcrypt → creates the `User` → signs a JWT → sets it as an `httpOnly` cookie → returns `{id, firstName, lastName, email, role}`.
4. Frontend should call `setUser()` with that result and redirect to `/home`.

| Piece | Status | Note |
| --- | --- | --- |
| Form → request | ✅ | |
| Club lookup by joinCode | ✅ | |
| Password hashing | ✅ | |
| Cookie set on success | ✅ | |
| Guardian-consent fields actually sent to the backend | ❌ | Collected in the UI but never included in the register request body — still unfixed |
| Error envelope | ✅ | Nested under `error:{}` |

## 2. Login

1. User fills `login/page.tsx` → `handleLogin` calls `POST /api/auth/login`.
2. `login` controller: finds user by email → `bcrypt.compare` on the password → resolves the club → signs a JWT (same `{id, role, clubId}` shape as register) → sets the cookie → returns the split `{firstName, lastName}` shape matching register.
3. Frontend calls `setUser(result)` then `router.push("/home")`.
4. On any later page load, `UserContext` calls `GET /api/auth/me`; the cookie rides along automatically, `authenticate` middleware verifies it and attaches `req.user`.

| Piece | Status | Note |
| --- | --- | --- |
| Credential check | ✅ | |
| Cookie set | ✅ | |
| Response shape matches register | ✅ | Was a single `name` field — fixed |
| Frontend calls `setUser()` after login | ✅ | Was missing — caused a redirect loop |
| `GET /auth/me` exists and works | ✅ | Lives in `profile.controller.ts` |

## 3. Home (Dashboard)

1. `home/page.tsx` mounts → `useUser()` returns `{user, loading}` from context.
2. While `loading` or no `user`, shows a loading state; a `useEffect` redirects to `/login` if still no user once loading finishes (never redirects directly in render — that caused a "Cannot update a component while rendering" error).
3. Once `user` exists: greeting uses the real `user.firstName`.
4. Streak, points, rank, and the week's discussion question are still `MOCK` data — no live call for these yet.

| Piece | Status | Note |
| --- | --- | --- |
| Auth guard + loading state | ✅ | |
| Real greeting | ✅ | |
| Real streak/points/rank | ❌ | Still `MOCK`; needs `GET /auth/me`'s `stats` wired into the UI |
| Discussion question | ❌ | Needs `GET /chapter/current` wired in — backend route works, frontend doesn't call it on this page yet |

## 4. Reading a Chapter

1. Frontend should call `GET /api/chapters/current` to get this week's `ReadingSchedule`.
2. Frontend calls `GET /api/chapters/:id/reading` to get (or auto-create) the user's `ReadingLog`.
3. As the user marks a day read, `POST /api/chapters/:id/reading/daily` fires.

| Piece | Status | Note |
| --- | --- | --- |
| `GET /chapters/current` | ✅ | Tenant-isolated by `clubId` |
| `GET /chapters/:id/reading` | ✅ | Auto-creates a `ReadingLog` on first fetch |
| `POST /chapters/:id/reading/daily` | ✅ | |
| Any frontend screen actually calling these | ❌ | Backend ready; no reading-tracker UI built against it yet |

## 5. Submitting Takeaways & Scoring

Intended flow: submit 5 takeaways → club admin reviews → approval writes a `PointsLog` entry and bumps `UserStat`.

| Piece | Status | Note |
| --- | --- | --- |
| Submission model | ❌ | Doesn't exist |
| Submit endpoint | ❌ | |
| Review endpoint | ❌ | |
| PointsLog ledger | ❌ | |
| `review/page.tsx` | ❌ | Entirely `MOCK` data |

## 6. Profile & Stats

| Piece | Status | Note |
| --- | --- | --- |
| Name/email/role/logout | ✅ | |
| `UserStat` auto-create + correct fetch | ✅ | Fixed from `findOne({id})` to `findOne({userId})` |
| Stats actually rendered on this page | ❌ | Backend returns real stats via `/auth/me`; page still shows `MOCK` |
| Defensive guards on firstName/lastName | ✅ | Added after a crash on `user.firstName[0]` |

## 7. Leaderboard / Board

| Piece | Status | Note |
| --- | --- | --- |
| `GET /teams` | ✅ | Not yet scoped to caller's club |
| `GET /leaderboard/individual` | ❌ | |
| `GET /leaderboard/teams` | ❌ | |
| `board/page.tsx` | ❌ | Entirely `MOCK` — depends on Submission/PointsLog first |

## 8. Chat

| Piece | Status | Note |
| --- | --- | --- |
| `chat/page.tsx` UI | ✅ | Two mock rooms, bubble layout, sticky input |
| Message history endpoint | ❌ | |
| Send-message endpoint | ❌ | |
| Socket.IO server + auth handshake | ❌ | Nothing wired up yet |

## 9. Logout

1. User clicks Logout → `POST /api/auth/logout`.
2. Controller clears the `token` cookie.
3. Frontend sets `user` back to `null` and redirects to `/login`.

| Piece | Status | Note |
| --- | --- | --- |
| Backend clears cookie | ✅ | |
| Frontend clears context + redirects | ❓ | Not confirmed wired on the Logout button — check it actually calls this endpoint and clears `user` |

---

## What changed after this doc was written

A dedicated `readingSchedule.controller.ts` + `readingSchedule.service.ts` were built with a real lifecycle:

- `POST /reading-schedule` — leader creates a **draft**
- `PATCH /reading-schedule/:id` — edit while still draft
- `PATCH /reading-schedule/:id/publish` — draft → published
- `PATCH /reading-schedule/:id/close` — published → closed
- `GET /reading-schedule/current` — published + today between `startDay`/`deadline`
- `GET /reading-schedule/:id`, `GET /reading-schedule` — detail/history

This should **replace** the simpler `GET /chapter/current` path above — don't maintain both. Role check (`isLeader`) currently gates on `["leader", "admin"]` — verify against the real `User` role enum.

Seed scripts exist for Club → Book → Chapters → ReadingSchedule (the last one creates-and-immediately-publishes a schedule via the service layer, to unblock testing the reading flow before the leader-facing create/publish UI exists).
