import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

/**
 * The backend's .env, wherever the process was started from. `npm run dev` in backend/ finds it in
 * the working directory; the Next.js app (frontend/) loads this same backend in-process — for the
 * /api bridge and for server-rendered pages — and its working directory is frontend/, which has no
 * such file. Without the second path every in-process read failed locally with "MONGODB_URI is
 * required", and the landing page showed "Unable to load classes".
 *
 * dotenv never overrides a variable that is already set, so real environment variables (Vercel)
 * always win, and of the two files the first one found takes precedence.
 */
for (const file of [path.resolve(process.cwd(), '.env'), path.resolve(process.cwd(), '..', 'backend', '.env')]) {
  dotenv.config({ path: file });
}

/**
 * True when this process is a Vercel Function (Vercel sets VERCEL=1 during both build
 * and runtime). Three things differ there and nowhere else: the filesystem is read-only
 * apart from /tmp, the frontend is served from the same origin as the API, and calling
 * process.exit() takes down an instance that may be serving other requests.
 */
export const isServerless = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

/**
 * Largest request body a Vercel Function accepts, minus room for the multipart envelope
 * around the file (boundaries, the filename, the other form fields).
 *
 * Only binds when the bytes have to travel through the API — a provider that can presign
 * sends them straight to the bucket and never meets this. It matters because the platform
 * enforces it *before* the function runs: without checking first, an oversized upload is
 * refused by Vercel with a response this app never produced and cannot explain, so the
 * user sees a bare failure on a file that was simply too big.
 */
export const PROXY_UPLOAD_LIMIT_BYTES = Math.floor(4.5 * 1024 * 1024) - 64 * 1024;

/** Coerces the loose strings people actually put in .env files into booleans. */
const boolish = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v.trim() === '') return def;
      return ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
    });

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

/**
 * Cookies must carry Secure in any deployed environment. Defaulting this off everywhere
 * would mean one forgotten .env line silently ships session cookies over plaintext, so
 * the default tracks the environment and only an explicit value overrides it.
 */
const secureByDefault = isServerless || process.env.NODE_ENV === 'production';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),

  /**
   * Origin that media URLs are built against. Empty means "same origin as the request",
   * which is what a single-project Vercel deployment wants: the API and the frontend
   * share a domain there, so `/api/media/...` already resolves correctly, and hardcoding
   * a host would break every preview deployment, each of which gets its own URL.
   */
  API_BASE_URL: z.string().default(isServerless ? '' : 'http://localhost:5000'),

  // MongoDB Atlas connection string. Required, with no fallback on purpose: a default
  // here would let the app start against some other database and silently write there.
  MONGODB_URI: z
    .string({ error: (issue) => (issue.input === undefined ? 'MONGODB_URI is required' : undefined) })
    .trim()
    .min(1, 'MONGODB_URI is required')
    .refine((v) => v.startsWith('mongodb://') || v.startsWith('mongodb+srv://'), {
      message: 'MONGODB_URI must be a mongodb:// or mongodb+srv:// connection string',
    }),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  MEDIA_TOKEN_EXPIRES_IN: z.string().default('2h'),
  /** Lifetime of the token that authorises one direct-to-bucket upload. */
  UPLOAD_TOKEN_EXPIRES_IN: z.string().default('30m'),

  COOKIE_NAME: z.string().default('mt_session'),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_SECURE: boolish(secureByDefault),
  COOKIE_DOMAIN: optionalString,

  /**
   * Defaults for `npm run create-admin` only — sign-in always checks the database. There is
   * deliberately no ADMIN_PASSWORD: a plaintext password never belongs in a config file. Use
   * `create-admin -- <email> --prompt`, or a bcrypt ADMIN_PASSWORD_HASH for unattended setups.
   */
  ADMIN_EMAIL: optionalString,
  ADMIN_NAME: optionalString,
  ADMIN_PASSWORD_HASH: optionalString,

  FRONTEND_URL: z.string().default('http://localhost:3000'),
  /** Website or e-mail sent to Wikimedia with image searches (Knowledge Hub). Optional: raises their request limit. */
  IMAGE_SEARCH_CONTACT: z
    .string()
    .trim()
    .max(200)
    .regex(/^[\x20-\x7e]*$/, 'Use a plain website address or e-mail')
    .default(''),

  /**
   * How many proxy hops sit in front of this app, for X-Forwarded-For. Security-relevant
   * rather than cosmetic: it decides which address the login rate limiter counts against,
   * so trusting more hops than actually exist lets a caller spoof the header and claim a
   * fresh quota per forged IP. On Vercel there is exactly one hop.
   */
  TRUST_PROXY: z.string().default(isServerless ? '1' : ''),

  STORAGE_PROVIDER: z.enum(['local', 'r2', 's3', 'gridfs']).default('local'),

  /**
   * Permits STORAGE_PROVIDER=local on a host where the filesystem does not persist,
   * which the storage factory otherwise refuses outright.
   *
   * Exists for exactly one caller: smoke-vercel.mts, which runs the deployed shape
   * (VERCEL=1, the API inside Next.js) against a throwaway database specifically so the
   * check needs no credentials and no real bucket. Nothing else should set it — in a real
   * deployment it re-enables the silent data loss the refusal exists to prevent, since
   * every uploaded file would go to a disk that is discarded with the instance.
   */
  ALLOW_LOCAL_STORAGE_ON_SERVERLESS: boolish(false),
  // Directory the `local` storage provider writes to, relative to backend/.
  // LOCAL_STORAGE_DIR is the previous name for this and is still honoured below.
  UPLOAD_DIR: z.string().optional(),
  LOCAL_STORAGE_DIR: z.string().optional(),

  /**
   * Scratch space for bytes on their way somewhere else. Defaults per environment (see
   * `tmpDir` below) and is almost never worth setting.
   *
   * It exists because the default is one directory shared by every process on the machine,
   * which the test suites cannot work with: they run in parallel and each asserts that its
   * uploads leave no temp file behind, so one suite would see another's in-flight files and
   * report a leak that is not there. Pointing each at its own directory makes that question
   * answerable. Same reasoning as UPLOAD_DIR above.
   */
  TMP_DIR: z.string().optional(),

  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET_NAME: optionalString,
  /**
   * Public base URL for a bucket deliberately served publicly (a custom domain or CDN
   * bound to it). Optional, and best left unset: with no value the app has no direct URL
   * to hand out, so every file is served through this API behind an ownership check, via
   * short-lived presigned URLs. Setting it declares the bucket readable by anyone holding
   * an object's address, and media URLs stop being access-controlled.
   */
  R2_PUBLIC_BASE_URL: optionalString,

  S3_REGION: optionalString,
  S3_ACCESS_KEY_ID: optionalString,
  S3_SECRET_ACCESS_KEY: optionalString,
  S3_BUCKET_NAME: optionalString,
  S3_ENDPOINT: optionalString,
  S3_FORCE_PATH_STYLE: boolish(false),

  MAX_FILE_SIZE_MB: z.coerce.number().int().positive().default(500),
  MAX_FILES_PER_UPLOAD: z.coerce.number().int().positive().default(25),

  LOGIN_RATE_LIMIT_WINDOW_MIN: z.coerce.number().int().positive().default(15),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  /**
   * Where password-reset emails actually go. `console` just logs that an email would have
   * been sent — never its body, which carries a one-time token — instead of delivering it.
   * That is the only thing that can run with no setup, so it is the default everywhere
   * except a real deployment, where forgetting to configure `resend` or `smtp` must fail
   * loudly rather than silently drop every reset email. Same reasoning as `secureByDefault`
   * above. `resend` is the default outside development because it needs one variable
   * (RESEND_API_KEY) against SMTP's four or five.
   */
  EMAIL_PROVIDER: z.enum(['console', 'resend', 'smtp']).default(secureByDefault ? 'resend' : 'console'),
  /**
   * Where verification texts go. Only `mock` exists today: it sends nothing, logs the message
   * (with the code) only in development, and is refused in production — mobile signup then
   * answers "not available" rather than pretending. Add a real provider in services/sms/.
   */
  SMS_PROVIDER: z.enum(['mock']).default('mock'),

  /**
   * OAuth client ID (Web application) from Google Cloud Console, for "Continue with Google".
   * Public by design — it is sent to the browser — and the only Google setting needed: the
   * ID-token flow used here has no client secret. Unset → Google sign-in reports itself as
   * not configured instead of pretending to work.
   */
  GOOGLE_CLIENT_ID: optionalString,
  /** "From" address/header on outgoing mail, e.g. "media_tool <no-reply@yourdomain.com>". */
  EMAIL_FROM: optionalString,
  /** Where the Contact page's enquiries are delivered; the EMAIL_FROM address when unset. */
  SUPPORT_EMAIL: optionalString,
  RESEND_API_KEY: optionalString,
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  /** Set for port 465 (implicit TLS). Port 587/25 use STARTTLS and should leave this off. */
  SMTP_SECURE: boolish(false),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
  const summary = `Invalid environment configuration:\n${issues}`;

  // eslint-disable-next-line no-console
  console.error(`\n${summary}\n\nCheck backend/.env against backend/.env.example.\n`);

  /**
   * Always thrown, never process.exit().
   *
   * Three different kinds of process load this module: the standalone API server, the
   * one-off CLI scripts, and the Vercel Function that Next.js builds from
   * app/api/[...path]/route.ts. Only the first of those owns its process. Exiting from
   * inside a module the other two merely import takes the host down with it — a Next.js
   * server dies mid-request with no response at all, instead of returning a 500 naming
   * the variable that is missing, and a serverless instance drops whatever other requests
   * it was serving.
   *
   * Deciding to exit belongs to whoever owns the process. server.ts catches this and
   * exits 1 with the message above, so `npm run dev` behaves exactly as it always has.
   */
  throw new Error(summary);
}

const raw = parsed.data;

/**
 * ADMIN_PASSWORD is no longer read by anything (it isn't in the schema, so it never reaches
 * `env`). Say so — by name only — so a leftover plaintext password gets removed.
 */
if (process.env.ADMIN_PASSWORD) {
  // eslint-disable-next-line no-console
  console.warn('ADMIN_PASSWORD is set but no longer used. Remove it from backend/.env (and any hosting settings); see `npm run create-admin -- <email> --prompt`.');
}

/** UPLOAD_DIR is the documented name; LOCAL_STORAGE_DIR stays supported for older .env files. */
const uploadDir = raw.UPLOAD_DIR ?? raw.LOCAL_STORAGE_DIR ?? 'uploads';

/** Express's `trust proxy` setting: a hop count, a named preset, or false when unset. */
function resolveTrustProxy(value: string): number | string | boolean {
  const trimmed = value.trim();
  if (trimmed === '') return false;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  if (trimmed.toLowerCase() === 'true') return true;
  if (trimmed.toLowerCase() === 'false') return false;
  return trimmed;
}

export const env = {
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isDevelopment: raw.NODE_ENV === 'development',
  isServerless,

  /** Every origin allowed to talk to this API with credentials. */
  imageSearchContact: raw.IMAGE_SEARCH_CONTACT,
  allowedOrigins: raw.FRONTEND_URL.split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean),

  /**
   * True when the browser reaches the API on the origin it loaded the app from, so no
   * cross-origin request is ever made and CORS has nothing left to negotiate.
   */
  isSameOrigin: raw.API_BASE_URL.trim() === '',

  trustProxy: resolveTrustProxy(raw.TRUST_PROXY),

  maxFileSizeBytes: raw.MAX_FILE_SIZE_MB * 1024 * 1024,

  /**
   * The ceiling that actually applies to an upload whose bytes pass through this API,
   * which is the lower of what the operator configured and what the platform will carry.
   * Providers that hand the browser a presigned URL are not subject to it; `gridfs` and
   * `local` are, because for them there is nowhere else for the bytes to go.
   */
  proxyUploadMaxBytes: isServerless
    ? Math.min(raw.MAX_FILE_SIZE_MB * 1024 * 1024, PROXY_UPLOAD_LIMIT_BYTES)
    : raw.MAX_FILE_SIZE_MB * 1024 * 1024,

  /** Absolute path used by the local storage provider. */
  localStorageRoot: path.isAbsolute(uploadDir)
    ? uploadDir
    : path.resolve(process.cwd(), uploadDir),

  /**
   * Scratch space for bytes on their way somewhere else (multer's landing zone, sharp's
   * thumbnail output). /tmp is the only writable path in a Vercel Function — everything
   * else in the bundle is read-only, so writing beside the source fails with EROFS.
   */
  tmpDir: raw.TMP_DIR
    ? path.resolve(raw.TMP_DIR)
    : isServerless
      ? '/tmp'
      : path.resolve(process.cwd(), 'tmp'),
} as const;

export type Env = typeof env;
