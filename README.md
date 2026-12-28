# media_tool

A learning platform with a private media library. It has classes and courses, a Knowledge Hub,
learning games, and storage for each adult's photos, videos and documents. An administrator manages
the content, pages and accounts, but can never open anyone's files.

| Area | What it offers | Details |
|---|---|---|
| Classes and courses | Class → subject → chapter → lesson, with quizzes and saved progress; AI-generated or hand-written | [§12](#12-courseclass-management) |
| Knowledge Hub (18+) | Articles with pictures, dates, places and a Hindi/English switch | [§13](#13-knowledge-hub) |
| Games | Kid Games by class and subject, plus Water Race, Memory Match, Reaction Test, Target Click, Number Puzzle, Snake and Ludo (online rooms too) | [§16](#16-online-ludo-server) |
| Media library (18+) | Folders, photos, videos, documents and Trash | [§3](#3-where-data-is-stored), [§9](#9-trash-and-data-safety) |
| Page access | What each signed-in user can open, by age and by the administrator's switches | [§14](#14-page-access-and-age) |
| Admin panel | Users, content, pages, reviews, activity, archive, trash, appearance | [§12](#12-courseclass-management)–[§15](#15-translate-button-in-the-admin-panel) |

| | |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, React Query |
| Backend | Node.js, Express 4, TypeScript, Mongoose, zod |
| Database | MongoDB (Atlas, your own server, or a built-in local one) |
| File storage | Pluggable: `local` disk, `gridfs`, Cloudflare `r2`, or Amazon `s3` |
| Auth | JWT in an HTTP-only cookie, bcrypt passwords; email, Google or mobile-number sign-up; 4-digit OTP for password reset |
| Realtime | Socket.IO server for online Ludo (`realtime/`), a separate Node process |
| AI (optional) | Anthropic, OpenAI or Gemini, for course generation, article descriptions and translation |

More detail lives in [`backend/README.md`](backend/README.md) (media library API),
[`realtime/README.md`](realtime/README.md) (Ludo server) and [`DEPLOYMENT.md`](DEPLOYMENT.md)
(Vercel, R2, GridFS, email setup).

---

## 1. Quick start

Requires Node.js 20.9+.

```bash
npm install                      # installs every workspace

cp backend/.env.example backend/.env             # then fill it in, see section 7
cp frontend/.env.local.example frontend/.env.local

npm run create-admin -- you@example.com --prompt   # optional: first admin (asks for the password, hidden)
npm run dev                      # backend :5000, frontend :3000, realtime :4001
```

Open `http://localhost:3000`, sign up (name, email, age, password), choose a plan, and you land on
your dashboard.

| Command | What it does |
|---|---|
| `npm run dev` | Backend, frontend and realtime together (`dev:backend` / `dev:frontend` / `dev:realtime` for one) |
| `npm run build` | Builds the backend, then the frontend |
| `npm run typecheck` | Builds the backend, then typechecks backend and frontend |
| `npm run lint` | Lints the frontend |
| `npm test` | Backend and frontend tests (`test:backend` / `test:frontend` for one) |
| `npm run test:realtime` | Realtime Ludo server tests |
| `npm run smoke` | End-to-end check of the Vercel-shaped build (run `npm run build` first) |
| `npm run create-admin` | Creates or updates an administrator (safe to re-run) |
| `npm run migrate-storage` | Copies files between storage providers (dry-run by default) |

Server-rendered public pages (home, classes, Knowledge Hub) run the **built** backend in
`backend/dist`, not its TypeScript source. After changing backend code, run `npm run build:backend`
and restart `npm run dev`, or those pages keep the old behaviour.

---

## 2. How it works

```
Browser ──► Next.js frontend ──► /api/* ──► Express API ──► MongoDB   (metadata, accounts, logs)
                                                      └──► Storage    (the actual file bytes)
```

- **Development:** Express runs on `:5000`, Next on `:3000`. The browser calls the API
  cross-origin with credentials, and CORS allows it.
- **Production (Vercel):** one project, one domain. The Express app is mounted inside a Next.js
  Route Handler (`frontend/app/api/[...path]/route.ts`), so there is one implementation of the
  API for both modes, no CORS, and first-party cookies.
- **Request path:** general middleware (helmet, CORS, body parsing, cookies, Mongo-operator
  sanitizer) → cross-site request guard → rate limit → route → `requireAuth` → `requirePage` (page
  access, [§14](#14-page-access-and-age)) → zod validation → controller → error handler.
- **Response format:** `{ success: true, data, meta? }` or
  `{ success: false, error: { message, details? } }`.

### Authentication

1. Signup and login set a JWT in the HTTP-only `mt_session` cookie. JavaScript never sees it.
   Default lifetime is 7 days (`JWT_EXPIRES_IN`); "remember me" decides whether it persists.
2. On **every** request `requireAuth` re-reads the user from MongoDB. A deactivated user, or a
   changed role, takes effect immediately instead of when the cookie expires.
3. `tokenVersion` on the user is embedded in the token. A completed password reset bumps it,
   which signs out every other device.
4. The frontend (`proxy.ts`) only checks that the cookie *exists*, to avoid a flash of
   protected UI. The real check is `GET /api/auth/me`. If the backend is merely unreachable the
   user sees a retry screen, not a sign-out.
5. **Ways to sign up:** email and password, *Continue with Google* (needs `GOOGLE_CLIENT_ID`), or a
   mobile number confirmed by a 4-digit code. Texts have only a `mock` provider so far, so mobile
   signup is unavailable in production until a real one is added in `backend/src/services/sms/`.
6. **Setup:** a new account chooses a plan at `/onboarding`. An account with no stored age (Google
   sign-ups, older accounts) is asked for it there once. Administrators skip this.
7. **Signing out** also revokes the session on the server (`revokedsessions`), so a copied cookie
   stops working. Administrators sign in at `/admin/login`.
8. **Forgot password:** email a 4-digit code (hashed, expiring, attempt-limited, resend
   cooldown) → `verify-otp` returns a short-lived reset token → `reset-password` requires that
   token, never the OTP → the user is signed back in.

### Data isolation

Every folder and media query is filtered by `ownerId`. Admin endpoints manage accounts, site
content and the activity log; they never open another user's files. Covered by `backend/tests/userIsolation.test.ts`.

---

## 3. Where data is stored

| Data | Where | Format / location | How it is read |
|---|---|---|---|
| Account (name, email, mobile, role) | MongoDB `users` | document | `GET /api/auth/me` |
| Password | MongoDB `users.passwordHash` | bcrypt hash only | compared at login |
| Profile photo | MongoDB `users.avatarUrl` | 256×256 WebP data URL, ~10–20 KB | returned with `/auth/me` |
| **Uploaded photos, videos, documents** | **The configured storage provider** (table below) | original bytes | `/api/media/:id/raw` and `/download` |
| Thumbnails | Same provider, `thumbnails/` prefix | 480 px WebP | `/api/media/:id/thumb` |
| File details (name, size, type, folder) | MongoDB `media` | document | `/api/media` |
| Folders | MongoDB `folders` | document | `/api/folders` |
| Age | MongoDB `users.age` | number, never sent to the browser | only `minor` / `adult` leaves the server |
| Classes, subjects, games, sections | MongoDB `contentitems` | document | `/api/content/catalog` |
| Courses and learner progress | MongoDB `courses`, `manualcourses`, `courseprogresses` | document | `/api/content/classes/...`, `/api/progress` |
| Knowledge Hub | MongoDB `knowledgearticles`, `knowledgecategories` | document | `/api/content/knowledge` |
| Class and article pictures | The storage provider, `content/images/` | WebP | `/api/content/images/:name` (public) |
| Audit log | MongoDB `activitylogs` | document | `/api/activity` |
| Password-reset OTP | MongoDB `users` | hash + expiry only | email delivers the code |
| Session | Browser cookie `mt_session` | signed JWT | sent automatically |
| Theme | Browser localStorage | | this device only |
| Upload temp files | `TMP_DIR` | deleted after processing | server only |

MongoDB holds **metadata only**, except with `gridfs` (see below). The file bytes live in the
storage provider chosen by `STORAGE_PROVIDER`:

| `STORAGE_PROVIDER` | Bytes live in | Use it for | Notes |
|---|---|---|---|
| `local` (default) | `backend/uploads/` on the server's disk | development | Not suitable for Vercel or any host with an ephemeral disk. No redundancy. |
| `gridfs` | Your MongoDB database | small deployments | Counts against your database's storage size. Uploads pass through the API. |
| `r2` | Cloudflare R2 bucket | production | Browser uploads directly to the bucket. |
| `s3` | Amazon S3 (or S3-compatible, e.g. MinIO) | production | Same direct-upload path as R2. |

Local layout:

```
backend/uploads/
├── images/<folderId or "unfiled">/<timestamp>-<random>.jpg
├── videos/<folderId or "unfiled">/...
├── documents/<folderId or "unfiled">/...
└── thumbnails/<generated-name>.webp
```

The folder segment is the folder's database id, not its name, so renaming or moving a folder
never moves a file. Changing `STORAGE_PROVIDER` does **not** move existing files; use
`npm run migrate-storage` (opt-in, dry-run by default, deletes nothing).

Users' files are never served from a public bucket URL. Every `<img>`, `<video>` and download link
points at the API, carrying a short-lived token scoped to that one file; ownership is checked
before the file is streamed or the (expiring) presigned redirect is issued.

---

## 4. Limits and capacity

| Question | Answer |
|---|---|
| Storage per user | **No per-user quota exists in the code.** A user can upload until the database or the storage provider runs out of room. |
| Max size of one file | `MAX_FILE_SIZE_MB`, default **500 MB**. |
| Files per upload request | `MAX_FILES_PER_UPLOAD`, default **25** (the UI sends one request per file regardless). |
| Serverless + `local`/`gridfs` | Bytes pass through the function, so the effective cap is about **4.4 MB per file**. Use `r2` or `s3` on Vercel. |
| Max number of users | **No cap in the code**; signup is open. Practical limit is your database and storage plan. Signup is throttled to 10 per IP per hour. |
| Request rate | API: 300 requests/min per IP. Login/password change: 10 failed attempts per 15 min per IP, and 20 failed sign-ins per account. OTP, contact form, reviews and Hindi translation for readers are limited separately. |
| Password | At least 3 characters (`strongPassword` in `authValidators.ts`). Raise this before opening the site widely. |
| Age | A whole number from 1 to 120, required to sign up by email or mobile. |
| Session length | 7 days by default. |
| Allowed file types | Checked by extension, mimetype and content (see `backend/src/config/constants.ts`). |

What actually bounds you depends on the provider (check current pricing, these change):

| Resource | Typical constraint |
|---|---|
| Atlas free tier (M0) | about 512 MB for all metadata and avatars. Each user document is a few KB plus up to ~20 KB of avatar, so this is room for thousands of users, but not for GridFS media. |
| Cloudflare R2 | generous free tier (around 10 GB), then billed per GB stored; no egress fees. |
| Amazon S3 | billed per GB stored plus transfer. |
| Local disk | whatever free space the server has. |

**Adding a per-user quota** is not built yet. The place for it is the upload path
(`presignUpload` and `uploadMedia` in `backend/src/services/mediaService.ts`): sum the user's
non-purged `media.size`, compare with a limit, and reject with a clear error. The dashboard
already computes "storage used", so the aggregation exists.

---

## 5. Database schema

The main collections in full, then the others in short. The models in `backend/src/models/` are
the reference.

### `users`

| Field | Type | Meaning |
|---|---|---|
| `name` | String (≤120) | Display name |
| `email` | String or null, unique, lowercase | Sign-in address; mobile accounts may have none |
| `passwordHash` | String, never selected by default | bcrypt (12 rounds) |
| `mobile` | String or null | Optional contact number |
| `phoneE164`, `phoneVerifiedAt` | String, Date | Verified number of a mobile account |
| `googleId`, `authProvider` | String, `email`/`mobile`/`google` | How the account was created |
| `age`, `ageRecordedAt` | Number, Date | Age as entered and when; never returned by the API |
| `onboardingRequired`, `onboardingCompletedAt` | Boolean, Date | Whether a plan is still to be chosen |
| `plan`, `subscriptionStatus`, ... | `free`/`pro`/`premium`, ... | Chosen plan and its state |
| `avatarUrl` | String or null | Profile photo as a data URL |
| `role` | `user` or `admin` | Admins are created only from the CLI |
| `isActive` | Boolean | `false` blocks sign-in immediately |
| `isEmailVerified` | Boolean | Reset to `false` when the email changes |
| `lastLoginAt`, `lastLoginIp` | Date, String | |
| `passwordReset*` | hashes, expiries, attempt count | OTP flow state, never selected by default |
| `tokenVersion` | Number | Bumped on password reset to invalidate sessions |
| `createdAt`, `updatedAt` | Date | |

### `folders`

| Field | Type | Meaning |
|---|---|---|
| `ownerId` | ref `User` | Owner |
| `name`, `slug` | String | Name and its lowercase form (unique among siblings, per owner) |
| `description` | String | Optional |
| `parentFolder` | ref `Folder` or null | Nesting |
| `path` | `[ObjectId]` | Ancestor chain, root first, for fast subtree queries |
| `coverImage` | ref `Media` | Optional |
| `itemCount` | Number | Direct, non-deleted files |
| `isDeleted`, `deletedAt` | Boolean, Date | Trash state |
| `deletedCascadeRoot` | ref `Folder` or null | Which folder's deletion trashed this one |
| `isProtected` | Boolean | If `true`, can never be deleted |

### `media`

| Field | Type | Meaning |
|---|---|---|
| `ownerId` | ref `User` | Owner; every query filters on it |
| `folderId` | ref `Folder` or null | `null` means unfiled |
| `originalName` | String | Name shown to the user |
| `storedName`, `storageKey` | String | Generated name and full key/path in storage |
| `storageProvider` | `local`, `gridfs`, `r2`, `s3` | Where the bytes are |
| `mimeType`, `fileType` | String, `image`/`video`/`document` | |
| `size` | Number | Bytes |
| `checksum` | String or null | SHA-256 of the validated bytes |
| `width`, `height`, `duration` | Number or null | Image and video metadata |
| `thumbnailKey` | String or null | Storage key of the thumbnail |
| `isDeleted`, `deletedAt`, `deletedCascadeRoot` | | Trash state |

### `activitylogs`

| Field | Meaning |
|---|---|
| `action` | `signup`, `login`, `login_failed`, `otp_*`, `password_*`, `folder_*`, `media_*`, `user_*`, `review_*`, `content_*`, `course_*`, `manual_course_*`, `knowledge_*`, `page_*`, ... (full list: `ACTIVITY_ACTIONS` in `constants.ts`) |
| `targetType`, `targetId`, `targetName`, `message` | What it happened to |
| `performedBy`, `performedByEmail` | Who did it |
| `ip`, `userAgent`, `metadata` | Context |

### Other collections

| Model | Holds |
|---|---|
| `ContentItem` | The catalog: classes, subjects, class–subject links, games, Kid Games, home-page sections, dashboard blocks, menu links |
| `Course` | One chapter: lessons, questions, activities, quiz, academic year and month |
| `ManualCourse` | A hand-written course: draft chapters and lessons, plus the published copy (`live`) |
| `CourseGenerationJob` | An AI course generation in progress, so it can be resumed |
| `CourseProgress` | A learner's lessons, position and quiz results per chapter |
| `KidGameRecord`, `KidGameProfile` | Scores per game; XP, streaks and achievements per learner |
| `KnowledgeArticle`, `KnowledgeCategory` | Articles (`content` original, `contentHi` Hindi) and their categories |
| `PageConfig` | Whether each user page is switched on, and its audience |
| `Review` | A user's rating and text, with its moderation state |
| `SiteSetting` | Theme settings, and the Knowledge Hub page heading and intro |
| `RevokedSession`, `PendingPhoneSignup`, `PhoneSendQuota` | Short-lived sign-in data; expires by itself |

---

## 6. API summary

All routes are under `/api` and need the session cookie unless noted. Endpoints of a page closed to
the caller answer 403 ([§14](#14-page-access-and-age)). Request and response details of the media
library are in [`backend/README.md`](backend/README.md); for the rest, see `backend/src/routes/`.

| Group | Endpoints |
|---|---|
| Auth (no login needed) | `POST /auth/signup`, `/auth/login`, `/auth/admin/login`, `/auth/google`, `/auth/signup/mobile` (+ `/resend`, `/verify`), `/auth/login/mobile`, `/auth/forgot-password`, `/auth/verify-otp`, `/auth/reset-password` |
| Auth (login needed) | `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/me`, `POST /auth/me/avatar`, `DELETE /auth/me/avatar`, `POST /auth/change-password`, `POST /auth/onboarding` (plan), `POST /auth/age` (once, when none is stored) |
| Page access | `GET /pages/access` (pages closed to the caller, and where to go instead) |
| Folders | `GET /folders`, `GET /folders/:id`, `POST /folders`, `PATCH /folders/:id`, `DELETE /folders/:id`, `POST /folders/:id/restore` |
| Media | `GET /media`, `GET /media/:id`, `POST /media/upload`, `POST /media/presign`, `POST /media/commit`, `POST /media/:id/thumbnail`, `PATCH /media/:id`, `POST /media/:id/move`, `DELETE /media/:id`, `POST /media/:id/restore`, `POST /media/bulk/delete`, `POST /media/bulk/move` |
| Media bytes (cookie or signed `?token=`) | `GET /media/:id/raw`, `/media/:id/thumb`, `/media/:id/download` |
| Trash | `GET /trash`, `GET /trash/:id/deletion-preview`, `POST /trash/:id/restore`, `DELETE /trash/:id/permanent`, `DELETE /trash/permanent` (up to 200 `ids`); both need `{"confirm":"DELETE PERMANENTLY"}` |
| Dashboard / Activity / Search | `GET /dashboard/stats`, `GET /dashboard/recent`, `GET /dashboard/storage`, `GET /activity`, `GET /search?q=` |
| Learning | `GET /progress/classes`, `/progress/overview`, `/progress/continue`, `/progress/classes/:slug`, `POST /progress/lessons`, `POST /progress/quiz`, `GET /kid-games/progress`, `POST /kid-games/results`, `PUT /kid-games/settings` |
| Reviews | `GET /reviews/public` (no login), `GET /reviews/me`, `POST /reviews`, `PUT /reviews/me` |
| Admin: accounts (admin role only) | `GET /admin/stats`, `GET /admin/activity`, `GET /admin/users`, `/admin/users/stats`, `/admin/users/:id`, `/admin/users/:id/activity`, `PATCH /admin/users/:id/status`, `PATCH /admin/users/:id/subscription`, `DELETE /admin/users/:id` |
| Admin: site | `GET /admin/pages`, `PATCH /admin/pages/:pageKey`, `GET`/`PATCH /admin/settings/appearance`, `/admin/reviews/*`, `/admin/content/*` |
| Admin: courses | `/admin/courses/*` (editor, publishing, AI generation), `/admin/manual-courses/*` |
| Admin: Knowledge Hub | `/admin/knowledge/*` (articles, categories, pictures, places, AI description, dates, Hindi) |
| Admin: translation | `POST /admin/translation` `{ text, to: "hi" \| "en" }`, see [§15](#15-translate-button-in-the-admin-panel) |
| Admin: archive and trash | `/admin/archive/*`, `/admin/trash/*`, `GET /admin/lifecycle/summary` |
| Admin: classes | `GET /admin/classes`, `GET /admin/classes/:level`, `POST /admin/classes`, `PATCH /admin/classes/:level`, `PATCH /admin/classes/:level/visibility`, `PATCH /admin/classes/:level/order`, `DELETE /admin/classes/:level` (archive), `POST /admin/classes/:level/restore`, `POST /admin/classes/:level/duplicate`, `POST /admin/classes/images` — see [§12](#12-courseclass-management) |
| Content (no login needed) | `GET /content/catalog`, `GET /content/images/:name`, `GET /content/classes/:slug/...` (curriculum, schedule, subjects, chapters, manual courses) |
| Knowledge Hub (18 and over) | `GET /content/knowledge`, `GET /content/knowledge/articles/:slug`, `POST /content/knowledge/articles/:slug/hindi` |
| Contact form (no login needed) | `POST /enquiries` |
| Health | `GET /api/health` |

### How an upload travels

| Step | Local / GridFS | R2 / S3 |
|---|---|---|
| 1 | Browser `POST /media/upload` (multipart, one request per file) | Browser `POST /media/presign`; the server derives the storage key itself |
| 2 | Server validates extension, mimetype and content, and enforces size | Browser `PUT`s the bytes straight to the bucket |
| 3 | `sharp` reads dimensions and makes the 480 px WebP thumbnail | Browser `POST /media/commit`; the server re-checks the object in the bucket, then makes the thumbnail |
| 4 | File and thumbnail are written to storage and read back to verify the checksum | |
| 5 | A `media` document is created, the folder's `itemCount` is updated, `media_uploaded` is logged | Same |

Video posters are captured in the browser from a frame of the video, so no ffmpeg is needed.

---

## 7. Configuration

Everything is documented inline in `backend/.env.example`. The ones that matter:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Atlas or server connection string, or `local` for a built-in MongoDB stored in `backend/.data/mongodb` |
| `JWT_SECRET` | Long random string: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `FRONTEND_URL` | Frontend origin (CORS and email links) |
| `STORAGE_PROVIDER` | `local`, `gridfs`, `r2`, `s3` (+ the matching `R2_*` / `S3_*` credentials) |
| `MAX_FILE_SIZE_MB`, `MAX_FILES_PER_UPLOAD` | Upload limits |
| `EMAIL_PROVIDER` | `console` (prints the OTP to the log), `smtp`, or `resend`, plus `EMAIL_FROM` and the provider's credentials |
| `GOOGLE_CLIENT_ID` | Turns on *Continue with Google* |
| `SMS_PROVIDER` | Only `mock` so far; mobile signup is refused in production with it |
| `SUPPORT_EMAIL` | Where the contact form is delivered (default: the `EMAIL_FROM` address) |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` | `anthropic`, `openai` or `gemini`. Unset: courses come from the offline template generator, and AI descriptions and new translations are unavailable |
| `AI_FALLBACK_MODEL` | Models to use for the Knowledge Hub while `AI_MODEL` is slow or overloaded |
| `IMAGE_SEARCH_CONTACT` | Public contact sent to Wikimedia for a higher picture-search limit |
| `JWT_EXPIRES_IN`, `COOKIE_*` | Session lifetime and cookie settings |
| `TRUST_PROXY` | Number of proxies in front of the app; decides which IP the rate limiters count |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` | Optional defaults for `npm run create-admin` (a bcrypt hash; plaintext `ADMIN_PASSWORD` is not read) |

Frontend (`frontend/.env.local`): `NEXT_PUBLIC_API_URL` (e.g. `http://localhost:5000/api`) and
`NEXT_PUBLIC_SESSION_COOKIE_NAME` (must match the backend's `COOKIE_NAME`). Production also needs
`NEXT_PUBLIC_REALTIME_URL` for online Ludo. The Ludo server has its own `realtime/.env.example`.

Never commit `.env`.

Administrators are created only from the command line, never through signup:
`npm run create-admin -- you@example.com --prompt` (asks for the password without echoing it).
The same command recovers access to an existing administrator: it sets a new password, re-activates
the account and signs out its other sessions, after you type the email to confirm.

---

## 8. Project layout

```
media_tool/
├── package.json            # npm workspaces root
├── frontend/
│   ├── app/                # public pages: home, classes, knowledge, contact, login, signup, ...
│   ├── app/(protected)/    # signed-in pages: dashboard, courses, games, kid-games, folders, media, ...
│   ├── app/admin/          # admin panel (its own sign-in page)
│   ├── app/api/[...path]/  # mounts the Express app on Vercel
│   ├── components/         # admin, auth, courses, games, kid-games, knowledge, marketing, media, ui, ...
│   ├── lib/                # api clients, auth, content, upload queue, theme, toast, server bridge
│   ├── tests/              # frontend tests
│   ├── hooks/, types/, utils/
│   └── proxy.ts            # cookie-presence redirect
├── backend/
│   ├── src/
│   │   ├── config/         # env validation, db connection, constants
│   │   ├── content/        # catalog seed, registry of user pages (userPages.ts)
│   │   ├── models/         # Mongoose models (section 5)
│   │   ├── routes/ controllers/ validators/ middleware/
│   │   ├── services/       # storage/, email/, sms/, curriculum/ (AI courses), knowledge/, media, ...
│   │   ├── utils/          # audience.ts (age rules), responses, errors, cookies, ...
│   │   └── scripts/        # create-admin, migrate-storage, generate-thumbnails, ...
│   ├── tests/              # backend tests
│   └── uploads/            # local provider's files (dev only, gitignored)
├── realtime/               # Socket.IO server for online Ludo
├── packages/ludo-core/     # Ludo rules shared by the browser and the realtime server
├── render.yaml             # Render setup for realtime/
├── DEPLOYMENT.md
└── scripts/dev.mjs         # runs the three servers with prefixed logs
```

---

## 9. Trash and data safety

This section is about users' files. Site content has its own Archive and Trash
([§12](#12-courseclass-management)).

- **Deleting is soft.** It sets `isDeleted` and `deletedAt`; no bytes are removed. Items sit in
  Trash until someone permanently deletes them. There is no automatic purge.
- **Folder deletes cascade safely.** Everything swept up by a folder delete is stamped with
  `deletedCascadeRoot`. Restoring the folder brings back exactly those items, and anything
  deleted separately beforehand stays in Trash.
- **Permanent delete is the only irreversible action** (`DELETE /trash/:id/permanent`). It needs
  the exact phrase `DELETE PERMANENTLY` (enforced on the server), only works on items already
  in Trash, clears storage before the database record so a failure can be retried, and never
  touches `isProtected` folders.
- **This is not a backup.** Soft delete protects against mis-clicks only. For real safety:
  - MongoDB: enable Atlas Cloud Backup (point-in-time restore on M10+) or scheduled
    `mongodump` shipped off the machine. Test a restore.
  - Buckets: enable versioning, a lifecycle rule for old versions, and ideally replication to
    a second region or account.
  - `local` storage: back up `backend/uploads/` yourself; it has no redundancy.
  - Restore the database and storage to nearby points in time. An unreferenced object is
    harmless; a record pointing at a missing object is not.

---

## 10. Security

- Passwords are bcrypt-hashed; hashes and OTP data are never selected or returned by default.
- HTTP-only session cookie; `Secure` defaults to on in production and on Vercel.
- Rate limits on the whole API, and stricter ones on login, signup, OTP and password change.
  Sign-in, signup, OTP, contact-form and reader-translation counters are kept in MongoDB, shared by
  every server instance. The general API and review limits are counted per instance.
- State-changing requests from another site are refused (`backend/src/middleware/originGuard.ts`).
- Page access is decided on the server from the stored account, never from anything the browser
  sends ([§14](#14-page-access-and-age)).
- Uploads are validated by extension, mimetype and content; request bodies, params and queries
  go through zod; Mongo operator keys (`$gt`, dotted paths) are stripped.
- Per-file signed tokens and ownership checks guard every media byte.
- The forgot-password endpoint reports unknown emails as "no account", which is a deliberate
  trade for usability and does reveal which addresses are registered.
- Known low-severity `npm audit` item: Express 4's `qs` dependency has no non-breaking fix;
  zod validation limits exposure.

---

## 11. Design notes

- **Thumbnails are made at upload time** with `sharp` (480 px WebP), so grids never load
  originals. `sharp.cache(false)` is set because Windows cannot delete files with open handles.
  Run `npm run generate-thumbnails` in `backend/` to backfill older uploads.
- **One HTTP request per uploaded file** gives each file its own progress, cancel and retry,
  and means one bad file can never fail another.
- **Bulk download** triggers one download per file rather than building an archive on the
  server (no archiving dependency).
- **Profile photos** are stored on the user document rather than in the media storage, so they
  work with every provider and need no extra serving route. They are cropped in the browser
  first, then re-encoded by the server.
- **Frontend and backend are decoupled:** the frontend never holds the JWT secret.

- **Responsive:** pages are laid out for 320 px phones up to 1920 px desktops, with no sideways page
  scroll.
- **No shadows on hover:** hover states use borders and flat fills. `frontend/tests/hoverShadow.test.ts`
  fails if a hover shadow is added.

---

## 12. Course/Class Management

Classes (Class 1–5, and any an administrator adds, up to Class 12) live in **one place**: the content catalog
in MongoDB (`contentitems`). There is no separate class collection and no hard-coded class
list on any page. Classes 1–5 are seeded into it on first start and edited there like any other.

| Catalog entry | What it is |
|---|---|
| `type: 'class'`, key `class-N` | A class: number (`classLevel`), title, display title (`subtitle`), short description, long description (`details`), image (`thumbnailUrl`), display order, `isVisible` / `isEnabled`, `archivedAt` |
| `type: 'subject'` | A subject shared by every class (name, description, mark) |
| `type: 'class_subject'` | "Class N offers this subject", with its order and visibility in that class |

**Flows**

- **Admin → Manage Courses** (`/admin/courses`, in the admin sidebar): every class, including
  hidden and archived ones, with search, filters and sorting. *Add Class* / *Edit*
  (`/admin/courses/new`, `/admin/courses/N`) edit the class, its image, its subjects (add,
  rename, reorder, hide, remove), visibility and display order in one save. *Hide*,
  *Archive* and *Delete* never erase anything: archived classes go to **Archive**, deleted ones to
  **Trash / Deleted**, and both can be restored with their subjects. The class number is fixed after creation, because games, subject links and
  every learner's progress are tied to it. The admin dashboard shows a live Courses summary.
- **Public** (signed out): the landing page's *Learn by Class* section lists the visible classes
  from the catalog (`GET /api/content/catalog`); each card opens `/classes/class-N` (picture,
  descriptions, subjects) and leads on to its subjects, chapters and lessons, readable without
  signing in. Its games need sign-in.
- **Users** (signed in): the dashboard's *My Classes* and `/courses` open the class's course pages,
  with the learner's own progress. The Kid Games hub opens the class's games (`/kid-games/class-N`).

**Course content**

| Kind | Where in Admin | Notes |
|---|---|---|
| AI Course Generator | Manage Courses → generate | Writes an outline, then chapter by chapter; a paused generation resumes from the same chapter. Saved as drafts until published. Without an AI key it uses templates, labelled as such. |
| Course editor | Manage Courses → class → subject | Chapters, lessons, questions, quiz, and the academic year and month a chapter belongs to |
| Manual Courses | Manual Courses | Written by hand; edits stay a draft until published, then replace the live copy |
| Lesson courses | Website & content → Lesson courses | Stand-alone lessons |

**Archive and Trash**: classes, subjects, courses, chapters, games, sections and Knowledge Hub
articles can be archived or deleted, and restored from `/admin/archive` or `/admin/trash`. Only
*Forever Delete* in Trash erases, after typing `DELETE`; built-in entries can't be erased. Manual
Courses have their own trash inside Manual Courses.

**Rules**

- *Visible* classes are listed everywhere; *hidden* ones are listed only in Manage Courses, but still
  open by direct link (which is how *Preview* works); *archived* ones are gone everywhere.
- Every write goes through `/api/admin/classes`, behind `requireAuth` + `requireAdmin` (role read
  from the session, never from the request), validated with Zod, and recorded in the activity log.
  Normal users get 403 and signed-out callers 401.
- Images are re-encoded to 1200×900 WebP and stored through the configured storage provider
  (`local`, `r2`, `s3` or `gridfs`) under `content/images/`; the API serves them publicly at
  `/api/content/images/<random>.webp`. The editor shrinks large photos in the browser first, so
  uploads stay under the 4.5 MB request limit on Vercel.
- Learning games exist in code for Hindi, English and Maths in Classes 1–5. A class or subject an
  administrator adds shows its subjects (and any lesson courses) with "Games coming soon".

**Code**: `backend/src/controllers/adminClassController.ts`, `backend/src/validators/classValidators.ts`,
`frontend/components/admin/courses/`, `frontend/app/admin/(dashboard)/courses/`,
`frontend/app/classes/[slug]/`, `frontend/lib/content/catalog.ts`. Tests:
`backend/tests/classManagement.test.ts`, `frontend/tests/catalogResolve.test.ts`.

---

## 13. Knowledge Hub

Articles on historical and general topics, at `/knowledge` and `/knowledge/<slug>`, for **signed-in
users aged 18 and over** only: a signed-out visitor is sent to sign in, an under-18 user to their
dashboard, and the API refuses both. Administrators manage them under **Admin → Knowledge Hub**.

- **Articles** have a category, content blocks, pictures with credits, dates, a place, people, tags,
  a timeline and a source. They can be drafts, published, disabled, featured, archived or deleted;
  only published, enabled articles in enabled categories can be read.
- **Help while writing:** title, place and picture suggestions (pictures come from Wikimedia), and,
  with an AI key, a generated description and looked-up dates. Nothing is saved until the
  administrator saves.
- **Hindi and English:** the original and the Hindi text are stored separately and the reader picks
  the language. If an article has no Hindi text, it is translated by AI the first time a reader asks,
  then kept.

**Code**: `backend/src/controllers/knowledgeController.ts`, `backend/src/services/knowledge/`,
`frontend/components/admin/knowledge/`, `frontend/components/knowledge/`. Tests:
`backend/tests/knowledgeHub.test.ts`, `frontend/tests/knowledge*.test.ts`.

---

## 14. Page access and age

A signed-in user can open a page when it is **switched on** by the administrator *and* **meant for
their age**.

| Signed-in user | Can open |
|---|---|
| Under 18 | Dashboard, Courses, Classes, Games, Kid Games, Profile, Settings |
| 18 and over | All of the above, plus Storage, Folders, Media, Documents, Trash, Activity and the Knowledge Hub |
| No age stored | Asked for it once at `/onboarding`; until then, only the pages open to everyone |
| Administrator | Everything |

- **The server decides.** Pages, menus and API endpoints all use the same rule
  (`backend/src/services/pageVisibility.ts`), so a closed page's data is refused too. The age stays
  on the server and is never taken from later requests.
- **Moving up is automatic.** Full years since the age was entered are added to it, so a 17-year-old
  becomes an adult after a year at the latest. Users can't change a stored age themselves.
- **Nothing is deleted** when a page closes: files and folders stay where they are.
- **Admin → Manage Pages** (`/admin/pages`) switches pages on and off, effective immediately. Hiding
  Storage also closes Folders, Media, Documents, Trash and uploads. The age group of a page is fixed
  in code.
- **Signed-out visitors** have no known age, so they can open only the public pages meant for everyone
  (home, classes and lessons). The Knowledge Hub sends them to sign in.

**Adding a user page:** register it in `backend/src/content/userPages.ts` and give its folder a layout
with `<PageGate route="...">`; `frontend/tests/pageVisibility.test.ts` fails until both are done.
Tests: `ageAccess.test.ts` and `pageVisibility.test.ts` in both `backend/tests/` and `frontend/tests/`.

---

## 15. Translate button in the admin panel

Description fields in the admin panel have a **Translate to Hindi / Translate to English** button. It
appears once the field has text and needs an AI key ([§7](#7-configuration)).

| Where | Fields |
|---|---|
| Manage Courses | Class description; course description, chapter description and chapter summary; AI Course Generator description |
| Manual Courses | Course, chapter and lesson descriptions |
| Website & content | Lesson course summary; description in the edit dialog of games, subjects and other entries |
| Knowledge Hub | Category description (new and edit) |

- The translation replaces the text in the field; **Save** is still needed.
- These fields store **one language**, whichever is in the field when saved. Only Knowledge Hub
  articles store both.
- Pressing the button again brings back the previous text without another AI request.
- A translation longer than the field allows is refused, not cut.

**Code**: `frontend/components/admin/TranslateButton.tsx`, `translateText` in
`backend/src/services/knowledge/translate.ts`, `POST /api/admin/translation`.

---

## 16. Online Ludo server

Online Ludo rooms run on a separate Socket.IO server (`realtime/`), because Vercel functions can't
hold WebSocket connections. Rooms live in memory: run one instance, and expect a restart to end
running games.

- Hosted on [Render](https://dashboard.render.com), set up by `render.yaml`.
- Health check: <https://media-tool-realtime.onrender.com/health>
- On Vercel, set `NEXT_PUBLIC_REALTIME_URL` to the server's address and redeploy. On Render, list the
  site's address in `ALLOWED_ORIGINS`.

Full steps and troubleshooting: [`realtime/README.md`](realtime/README.md).
