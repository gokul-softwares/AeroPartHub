import { Router, type Request, type Response } from "express";
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { authChallenges, authResetTokens, authSessions, authUsers, db } from "@workspace/db";

const router = Router();
const scryptAsync = promisify(scryptCallback);
const SESSION_COOKIE = "zeptron_session";
const FLOW_COOKIE = "zeptron_auth_flow";
const SESSION_SECRET = process.env.SESSION_SECRET;
const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_DELAY_MS = 30 * 1000;
const OTP_COOLDOWN_MS = 60 * 1000;
const SESSION_HOURS = 8;
const REMEMBER_DAYS = 7;
const rateLimitBuckets = new Map<string, { count: number; resetsAt: number }>();

type Channel = "email" | "sms";
type Purpose = "signup" | "login" | "password_reset";

if (!SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be configured before authentication routes can start.");
}

const ok = (res: Response, payload: Record<string, unknown> = {}) =>
  res.json({ ok: true, ...payload });

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ ok: false, code, message });

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function consumeRateLimit(req: Request, key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const address = req.ip || req.socket.remoteAddress || "unknown";
  const bucketKey = createHmac("sha256", SESSION_SECRET as string).update(`${key}:${address}`).digest("hex");
  const current = rateLimitBuckets.get(bucketKey);
  if (!current || current.resetsAt <= now) {
    rateLimitBuckets.set(bucketKey, { count: 1, resetsAt: now + windowMs });
    if (rateLimitBuckets.size > 5000) {
      for (const [oldKey, bucket] of rateLimitBuckets) {
        if (bucket.resetsAt <= now) rateLimitBuckets.delete(oldKey);
      }
    }
    return true;
  }
  if (current.count >= limit) return false;
  current.count += 1;
  return true;
}

function otpDigest(challengeId: string, purpose: Purpose, code: string) {
  return createHmac("sha256", SESSION_SECRET as string)
    .update(`${challengeId}:${purpose}:${code}`)
    .digest("hex");
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function setCookie(res: Response, name: string, value: string, maxAge: number) {
  res.cookie(name, value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

function clearCookie(res: Response, name: string) {
  res.clearCookie(name, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizePhone(value: string) {
  const trimmed = value.trim();
  const digits = trimmed.replace(/[^\d]/g, "");
  if (trimmed.startsWith("+")) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.startsWith("91") && digits.length === 12) return `+${digits}`;
  return `+${digits}`;
}

function normalizeIdentifier(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) {
    const email = trimmed.toLowerCase();
    return isEmail(email) ? { channel: "email" as const, identifier: email } : null;
  }
  const phone = normalizePhone(trimmed);
  return /^\+[1-9]\d{7,14}$/.test(phone)
    ? { channel: "sms" as const, identifier: phone }
    : null;
}

function maskIdentifier(identifier: string, channel: Channel) {
  if (channel === "email") {
    const [name, domain] = identifier.split("@");
    return `${name.slice(0, 1)}${"*".repeat(Math.max(2, name.length - 1))}@${domain}`;
  }
  return `${identifier.slice(0, 3)}${"*".repeat(Math.max(0, identifier.length - 5))}${identifier.slice(-2)}`;
}

function providerConfigured(channel: Channel) {
  if (channel === "email") {
    return Boolean(process.env.RESEND_API_KEY && process.env.AUTH_EMAIL_FROM);
  }
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_FROM_NUMBER,
  );
}

async function sendEmail(to: string, subject: string, text: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_EMAIL_FROM;
  if (!apiKey || !from) return false;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function sendSms(to: string, text: string) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  if (!sid || !token || !from) return false;

  const body = new URLSearchParams({ To: to, From: from, Body: text });
  const authorization = Buffer.from(`${sid}:${token}`).toString("base64");
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authorization}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function deliverCode(channel: Channel, identifier: string, code: string) {
  const message = `Your Zeptron verification code is ${code}. It expires in 5 minutes.`;
  return channel === "email"
    ? sendEmail(identifier, "Your Zeptron verification code", message)
    : sendSms(identifier, message);
}

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const derived = (await scryptAsync(password, salt, 64)) as Buffer;
  return `scrypt$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

async function verifyPassword(password: string, encoded: string | null) {
  if (!encoded) return false;
  const [algorithm, saltValue, hashValue] = encoded.split("$");
  if (algorithm !== "scrypt" || !saltValue || !hashValue) return false;
  const salt = Buffer.from(saltValue, "base64url");
  const expected = Buffer.from(hashValue, "base64url");
  const actual = (await scryptAsync(password, salt, expected.length)) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function passwordError(value: unknown) {
  if (typeof value !== "string" || value.length < 8) return "Use at least 8 characters.";
  if (!/[A-Z]/.test(value)) return "Add at least one uppercase letter.";
  if (!/\d/.test(value)) return "Add at least one number.";
  if (!/[^A-Za-z0-9]/.test(value)) return "Add at least one special character.";
  return null;
}

async function createChallenge(
  res: Response,
  options: {
    identifier: string;
    channel: Channel;
    purpose: Purpose;
    userId?: string | null;
    code: string;
  },
) {
  const id = randomUUID();
  const flowToken = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = new Date(now + OTP_TTL_MS);
  const resendAvailableAt = new Date(now + RESEND_DELAY_MS);

  await db.insert(authChallenges).values({
    id,
    flowTokenHash: digest(flowToken),
    identifier: options.identifier,
    channel: options.channel,
    purpose: options.purpose,
    codeHash: otpDigest(id, options.purpose, options.code),
    userId: options.userId ?? null,
    expiresAt,
    resendAvailableAt,
  });
  setCookie(res, FLOW_COOKIE, flowToken, 15 * 60 * 1000);
  return { id, expiresAt, resendAvailableAt };
}

async function currentChallenge(req: Request) {
  const flowToken = req.cookies?.[FLOW_COOKIE];
  if (!flowToken || typeof flowToken !== "string") return null;
  const [challenge] = await db
    .select()
    .from(authChallenges)
    .where(eq(authChallenges.flowTokenHash, digest(flowToken)))
    .limit(1);
  return challenge ?? null;
}

async function createSession(res: Response, userId: string, rememberMe: boolean) {
  const rawToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(
    Date.now() + (rememberMe ? REMEMBER_DAYS * 24 : SESSION_HOURS) * 60 * 60 * 1000,
  );
  await db.insert(authSessions).values({
    tokenHash: digest(rawToken),
    userId,
    expiresAt,
  });
  setCookie(res, SESSION_COOKIE, rawToken, expiresAt.getTime() - Date.now());
}

async function userFromSession(req: Request) {
  const rawToken = req.cookies?.[SESSION_COOKIE];
  if (!rawToken || typeof rawToken !== "string") return null;
  const [session] = await db
    .select({ user: authUsers, expiresAt: authSessions.expiresAt })
    .from(authSessions)
    .innerJoin(authUsers, eq(authSessions.userId, authUsers.id))
    .where(and(eq(authSessions.tokenHash, digest(rawToken)), gt(authSessions.expiresAt, new Date())))
    .limit(1);
  return session?.user ?? null;
}

function allowedScope(userRole: string, scope: unknown) {
  return scope === "admin"
    ? userRole === "admin" || userRole === "staff"
    : userRole === "customer";
}

function redirectForRole(role: string) {
  return role === "admin" || role === "staff" ? "/admin" : "/shop/";
}

function sendCodeNotConfigured(res: Response, channel: Channel) {
  const destination = channel === "email" ? "email" : "SMS";
  return fail(
    res,
    503,
    "PROVIDER_NOT_CONFIGURED",
    `${destination} delivery is not configured yet. Contact the Zeptron team to enable verification.`,
  );
}

router.get("/auth/config", (_req, res) => {
  return ok(res, {
    emailDelivery: providerConfigured("email"),
    smsDelivery: providerConfigured("sms"),
    googleSignIn: Boolean(
      process.env.GOOGLE_CLIENT_ID &&
        process.env.GOOGLE_CLIENT_SECRET &&
        process.env.GOOGLE_REDIRECT_URI,
    ),
  });
});

router.get("/auth/flow", async (req, res) => {
  const challenge = await currentChallenge(req);
  if (!challenge || challenge.expiresAt.getTime() <= Date.now()) {
    clearCookie(res, FLOW_COOKIE);
    return fail(res, 404, "AUTH_FLOW_NOT_FOUND", "This verification step has expired. Start again.");
  }
  return ok(res, {
    purpose: challenge.purpose,
    channel: challenge.channel,
    maskedIdentifier: maskIdentifier(challenge.identifier, challenge.channel as Channel),
    ...(challenge.purpose === "signup" && challenge.verifiedAt ? { verifiedIdentifier: challenge.identifier } : {}),
    resendAvailableAt: challenge.resendAvailableAt.toISOString(),
    expiresAt: challenge.expiresAt.toISOString(),
    verified: Boolean(challenge.verifiedAt),
  });
});

router.post("/auth/signup/start", async (req, res) => {
  if (!consumeRateLimit(req, "signup-start", 12, 15 * 60 * 1000)) {
    return fail(res, 429, "RATE_LIMITED", "Too many requests. Please wait and try again.");
  }
  const channel = req.body?.channel as Channel;
  const identifier = typeof req.body?.identifier === "string" ? req.body.identifier.trim() : "";
  if (channel !== "email" && channel !== "sms") {
    return fail(res, 400, "INVALID_CHANNEL", "Choose email or mobile verification.");
  }
  const normalized = channel === "email"
    ? (isEmail(identifier) ? identifier.toLowerCase() : null)
    : (/^\+[1-9]\d{7,14}$/.test(normalizePhone(identifier)) ? normalizePhone(identifier) : null);
  if (!normalized) return fail(res, 400, "INVALID_IDENTIFIER", channel === "email" ? "Enter a valid email address." : "Enter a valid mobile number.");

  const duplicate = await db
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(channel === "email" ? eq(authUsers.email, normalized) : eq(authUsers.phone, normalized))
    .limit(1);
  if (duplicate.length) {
    return fail(res, 409, "IDENTIFIER_IN_USE", `This ${channel === "email" ? "email address" : "mobile number"} is already registered. Sign in instead.`);
  }
  if (!providerConfigured(channel)) return sendCodeNotConfigured(res, channel);

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const challenge = await createChallenge(res, {
    identifier: normalized,
    channel,
    purpose: "signup",
    code,
  });
  const delivered = await deliverCode(channel, normalized, code);
  if (!delivered) {
    await db.delete(authChallenges).where(eq(authChallenges.id, challenge.id));
    clearCookie(res, FLOW_COOKIE);
    return fail(res, 502, "DELIVERY_FAILED", "We could not send the verification code. Try again shortly.");
  }
  return ok(res, { maskedIdentifier: maskIdentifier(normalized, channel) });
});

router.post("/auth/resend", async (req, res) => {
  if (!consumeRateLimit(req, "otp-resend", 10, 60 * 60 * 1000)) {
    return fail(res, 429, "RATE_LIMITED", "Too many requests. Please wait and try again.");
  }
  const challenge = await currentChallenge(req);
  if (!challenge) return fail(res, 404, "AUTH_FLOW_NOT_FOUND", "Start the verification step again.");
  const now = Date.now();
  if (challenge.expiresAt.getTime() <= now) {
    return fail(res, 410, "OTP_EXPIRED", "This code expired. Start the verification step again.");
  }
  if (challenge.verifiedAt) return fail(res, 409, "ALREADY_VERIFIED", "This verification step is already complete.");
  if (challenge.cooldownUntil && challenge.cooldownUntil.getTime() > now) {
    return fail(res, 429, "OTP_COOLDOWN", "Please wait before requesting another code.");
  }
  if (challenge.resendAvailableAt.getTime() > now) {
    return fail(res, 429, "RESEND_TOO_SOON", "A new code is not available yet.");
  }
  const channel = challenge.channel as Channel;
  if (!providerConfigured(channel)) return sendCodeNotConfigured(res, channel);

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const nextExpiry = new Date(now + OTP_TTL_MS);
  const nextResend = new Date(now + RESEND_DELAY_MS);
  if (challenge.purpose !== "login" || challenge.userId) {
    const delivered = await deliverCode(channel, challenge.identifier, code);
    if (!delivered) return fail(res, 502, "DELIVERY_FAILED", "We could not send the verification code. Try again shortly.");
  }
  await db.update(authChallenges).set({
    codeHash: otpDigest(challenge.id, challenge.purpose as Purpose, code),
    expiresAt: nextExpiry,
    resendAvailableAt: nextResend,
    attemptCount: 0,
    cooldownUntil: null,
    verifiedAt: null,
  }).where(eq(authChallenges.id, challenge.id));
  return ok(res);
});

async function verifyCurrentCode(req: Request, res: Response) {
  const challenge = await currentChallenge(req);
  if (!challenge) {
    fail(res, 404, "AUTH_FLOW_NOT_FOUND", "Start the verification step again.");
    return null;
  }
  const now = Date.now();
  if (challenge.cooldownUntil && challenge.cooldownUntil.getTime() > now) {
    fail(res, 429, "OTP_COOLDOWN", "Too many incorrect codes. Wait 60 seconds and try again.");
    return null;
  }
  if (challenge.expiresAt.getTime() <= now) {
    fail(res, 410, "OTP_EXPIRED", "This code expired. Request a new one.");
    return null;
  }
  const code = typeof req.body?.code === "string" ? req.body.code : "";
  if (!/^\d{6}$/.test(code)) {
    fail(res, 400, "INVALID_OTP", "Enter the six-digit code.");
    return null;
  }
  if (!safeEqual(otpDigest(challenge.id, challenge.purpose as Purpose, code), challenge.codeHash)) {
    const nextAttempt = challenge.attemptCount + 1;
    const cooldownUntil = nextAttempt >= 3 ? new Date(now + OTP_COOLDOWN_MS) : null;
    await db.update(authChallenges).set({
      attemptCount: nextAttempt >= 3 ? 0 : nextAttempt,
      cooldownUntil,
    }).where(eq(authChallenges.id, challenge.id));
    fail(
      res,
      nextAttempt >= 3 ? 429 : 400,
      nextAttempt >= 3 ? "OTP_COOLDOWN" : "INVALID_OTP",
      nextAttempt >= 3 ? "Too many incorrect codes. Wait 60 seconds and try again." : "That code is incorrect. Check it and try again.",
    );
    return null;
  }
  return challenge;
}

router.post("/auth/signup/verify", async (req, res) => {
  const challenge = await verifyCurrentCode(req, res);
  if (!challenge) return;
  if (challenge.purpose !== "signup") return fail(res, 400, "WRONG_AUTH_FLOW", "Start signup to verify this code.");
  await db.update(authChallenges).set({
    verifiedAt: new Date(),
    expiresAt: new Date(Date.now() + 15 * 60 * 1000),
  }).where(eq(authChallenges.id, challenge.id));
  return ok(res, { next: "/signup/complete-profile" });
});

router.post("/auth/signup/complete", async (req, res) => {
  const challenge = await currentChallenge(req);
  if (!challenge || challenge.purpose !== "signup" || !challenge.verifiedAt || challenge.expiresAt.getTime() <= Date.now()) {
    return fail(res, 403, "VERIFICATION_REQUIRED", "Verify your registration code before creating an account.");
  }
  const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const passwordIssue = passwordError(password);
  if (fullName.length < 2) return fail(res, 400, "INVALID_NAME", "Enter your full name.");
  if (fullName.length > 120) return fail(res, 400, "INVALID_NAME", "Your name must be 120 characters or fewer.");
  if (passwordIssue) return fail(res, 400, "WEAK_PASSWORD", passwordIssue);

  const channel = challenge.channel as Channel;
  const duplicate = await db
    .select({ id: authUsers.id })
    .from(authUsers)
    .where(channel === "email" ? eq(authUsers.email, challenge.identifier) : eq(authUsers.phone, challenge.identifier))
    .limit(1);
  if (duplicate.length) return fail(res, 409, "IDENTIFIER_IN_USE", "This account identifier is already registered.");

  const userId = randomUUID();
  const [user] = await db.insert(authUsers).values({
    id: userId,
    email: channel === "email" ? challenge.identifier : null,
    phone: channel === "sms" ? challenge.identifier : null,
    fullName,
    passwordHash: await hashPassword(password),
    emailVerified: channel === "email",
    phoneVerified: channel === "sms",
    role: "customer",
  }).returning();

  await createSession(res, userId, true);
  await db.delete(authChallenges).where(eq(authChallenges.id, challenge.id));
  clearCookie(res, FLOW_COOKIE);
  return ok(res, {
    user: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone, role: user.role },
    redirectTo: "/shop/",
  });
});

router.post("/auth/login", async (req, res) => {
  if (!consumeRateLimit(req, "password-login", 30, 15 * 60 * 1000)) {
    return fail(res, 429, "RATE_LIMITED", "Too many sign-in attempts. Please wait and try again.");
  }
  const normalized = normalizeIdentifier(req.body?.identifier);
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const scope = req.body?.scope === "admin" ? "admin" : "customer";
  if (!normalized || !password) return fail(res, 400, "INVALID_INPUT", "Enter your email or mobile number and password.");

  const [user] = await db.select().from(authUsers).where(
    normalized.channel === "email" ? eq(authUsers.email, normalized.identifier) : eq(authUsers.phone, normalized.identifier),
  ).limit(1);
  if (!user) return fail(res, 401, "INVALID_CREDENTIALS", "Invalid email/mobile number or password.");
  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    return fail(res, 423, "ACCOUNT_LOCKED", "Sign-in is temporarily paused for security. Please try again later.");
  }
  const validPassword = await verifyPassword(password, user.passwordHash);
  if (!validPassword || !allowedScope(user.role, scope)) {
    const [updated] = await db.update(authUsers).set({
      failedLoginAttempts: sql<number>`${authUsers.failedLoginAttempts} + 1`,
      lockedUntil: sql<Date | null>`CASE WHEN ${authUsers.failedLoginAttempts} + 1 >= 5 THEN NOW() + INTERVAL '15 minutes' ELSE ${authUsers.lockedUntil} END`,
      updatedAt: new Date(),
    }).where(eq(authUsers.id, user.id)).returning({
      failedLoginAttempts: authUsers.failedLoginAttempts,
      lockedUntil: authUsers.lockedUntil,
    });
    if (updated?.lockedUntil && updated.lockedUntil.getTime() > Date.now()) {
      return fail(res, 423, "ACCOUNT_LOCKED", "Sign-in is temporarily paused for security. Please try again later.");
    }
    return fail(res, 401, "INVALID_CREDENTIALS", "Invalid email/mobile number or password.");
  }

  await db.update(authUsers).set({ failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(authUsers.id, user.id));
  await createSession(res, user.id, req.body?.rememberMe === true);
  const redirectTo = redirectForRole(user.role);
  if (scope === "admin" && redirectTo === "/shop/") {
    clearCookie(res, SESSION_COOKIE);
    return fail(res, 403, "ADMIN_ACCESS_REQUIRED", "This account is not authorised for staff access.");
  }
  return ok(res, {
    user: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone, role: user.role, permissions: user.permissions },
    redirectTo,
  });
});

router.post("/auth/login/otp/start", async (req, res) => {
  if (!consumeRateLimit(req, "otp-login-start", 15, 15 * 60 * 1000)) {
    return fail(res, 429, "RATE_LIMITED", "Too many sign-in attempts. Please wait and try again.");
  }
  const normalized = normalizeIdentifier(req.body?.identifier);
  if (!normalized) return fail(res, 400, "INVALID_IDENTIFIER", "Enter a valid email address or mobile number.");
  if (!providerConfigured(normalized.channel)) return sendCodeNotConfigured(res, normalized.channel);

  const [user] = await db.select().from(authUsers).where(
    normalized.channel === "email"
      ? and(eq(authUsers.email, normalized.identifier), eq(authUsers.emailVerified, true))
      : and(eq(authUsers.phone, normalized.identifier), eq(authUsers.phoneVerified, true)),
  ).limit(1);
  const isLocked = Boolean(user?.lockedUntil && user.lockedUntil.getTime() > Date.now());
  const canDeliver = Boolean(user && !isLocked);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const challenge = await createChallenge(res, {
    identifier: normalized.identifier,
    channel: normalized.channel,
    purpose: "login",
    userId: canDeliver ? user?.id ?? null : null,
    code: canDeliver ? code : randomBytes(8).toString("hex").slice(0, 6),
  });
  if (canDeliver && user) {
    const delivered = await deliverCode(normalized.channel, normalized.identifier, code);
    if (!delivered) {
      await db.delete(authChallenges).where(eq(authChallenges.id, challenge.id));
      clearCookie(res, FLOW_COOKIE);
      return fail(res, 502, "DELIVERY_FAILED", "We could not send a code. Try again shortly.");
    }
  }
  return ok(res, { maskedIdentifier: maskIdentifier(normalized.identifier, normalized.channel) });
});

router.post("/auth/login/otp/verify", async (req, res) => {
  const challenge = await verifyCurrentCode(req, res);
  if (!challenge) return;
  if (challenge.purpose !== "login" || !challenge.userId) {
    return fail(res, 401, "INVALID_CREDENTIALS", "That code is invalid or expired.");
  }
  const [user] = await db.select().from(authUsers).where(eq(authUsers.id, challenge.userId)).limit(1);
  if (!user || !allowedScope(user.role, req.body?.scope)) {
    return fail(res, 401, "INVALID_CREDENTIALS", "That code is invalid or expired.");
  }
  await createSession(res, user.id, true);
  await db.delete(authChallenges).where(eq(authChallenges.id, challenge.id));
  clearCookie(res, FLOW_COOKIE);
  return ok(res, {
    user: { id: user.id, fullName: user.fullName, email: user.email, phone: user.phone, role: user.role },
    redirectTo: redirectForRole(user.role),
  });
});

router.post("/auth/password/forgot", async (req, res) => {
  if (!consumeRateLimit(req, "password-recovery", 8, 60 * 60 * 1000)) {
    return fail(res, 429, "RATE_LIMITED", "Too many requests. Please wait before trying again.");
  }
  const normalized = normalizeIdentifier(req.body?.identifier);
  if (!normalized) return fail(res, 400, "INVALID_IDENTIFIER", "Enter a valid email address or mobile number.");
  if (!providerConfigured(normalized.channel)) return sendCodeNotConfigured(res, normalized.channel);
  if (normalized.channel === "email" && !process.env.AUTH_PUBLIC_URL) {
    return fail(res, 503, "PROVIDER_NOT_CONFIGURED", "Password-recovery links need the public app URL configured.");
  }
  const [user] = await db.select().from(authUsers).where(
    normalized.channel === "email" ? eq(authUsers.email, normalized.identifier) : eq(authUsers.phone, normalized.identifier),
  ).limit(1);

  if (!user) {
    if (normalized.channel === "sms") {
      await createChallenge(res, {
        identifier: normalized.identifier,
        channel: "sms",
        purpose: "password_reset",
        userId: null,
        code: randomBytes(8).toString("hex").slice(0, 6),
      });
    }
    return ok(res, { message: "If an account matches those details, recovery instructions will be sent." });
  }
  if (normalized.channel === "sms") {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const challenge = await createChallenge(res, {
      identifier: normalized.identifier,
      channel: "sms",
      purpose: "password_reset",
      userId: user.id,
      code,
    });
    const delivered = await deliverCode("sms", normalized.identifier, code);
    if (!delivered) {
      await db.delete(authChallenges).where(eq(authChallenges.id, challenge.id));
      clearCookie(res, FLOW_COOKIE);
      return fail(res, 502, "DELIVERY_FAILED", "We could not send a code. Try again shortly.");
    }
  } else {
    const publicUrl = process.env.AUTH_PUBLIC_URL;
    if (!publicUrl) {
      return fail(res, 503, "PROVIDER_NOT_CONFIGURED", "Password-recovery links need the public app URL configured.");
    }
    const rawToken = randomBytes(32).toString("base64url");
    await db.insert(authResetTokens).values({
      tokenHash: digest(rawToken),
      userId: user.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    const link = `${publicUrl.replace(/\/$/, "")}/reset-password#token=${encodeURIComponent(rawToken)}`;
    const delivered = await sendEmail(
      normalized.identifier,
      "Reset your Zeptron password",
      `Use this secure link within one hour to reset your password: ${link}`,
    );
    if (!delivered) {
      await db.delete(authResetTokens).where(eq(authResetTokens.tokenHash, digest(rawToken)));
      return fail(res, 502, "DELIVERY_FAILED", "We could not send recovery instructions. Try again shortly.");
    }
  }
  return ok(res, { message: "If an account matches those details, recovery instructions will be sent." });
});

router.post("/auth/password/reset/verify", async (req, res) => {
  const challenge = await verifyCurrentCode(req, res);
  if (!challenge) return;
  if (challenge.purpose !== "password_reset" || !challenge.userId) {
    return fail(res, 400, "WRONG_AUTH_FLOW", "Start password recovery to verify this code.");
  }
  await db.update(authChallenges).set({
    verifiedAt: new Date(),
    expiresAt: new Date(Date.now() + 15 * 60 * 1000),
  }).where(eq(authChallenges.id, challenge.id));
  return ok(res, { next: "/reset-password" });
});

router.post("/auth/password/reset/exchange", async (req, res) => {
  const rawToken = typeof req.body?.token === "string" ? req.body.token : "";
  if (!rawToken) return fail(res, 400, "RESET_LINK_INVALID", "This recovery link is invalid or expired. Start again.");
  const tokenHash = digest(rawToken);
  const [token] = await db.select().from(authResetTokens).where(
    and(eq(authResetTokens.tokenHash, tokenHash), isNull(authResetTokens.usedAt), gt(authResetTokens.expiresAt, new Date())),
  ).limit(1);
  if (!token) return fail(res, 400, "RESET_LINK_INVALID", "This recovery link is invalid or expired. Start again.");
  const [user] = await db.select().from(authUsers).where(eq(authUsers.id, token.userId)).limit(1);
  if (!user?.email) return fail(res, 400, "RESET_LINK_INVALID", "This recovery link is invalid or expired. Start again.");

  const challenge = await createChallenge(res, {
    identifier: user.email,
    channel: "email",
    purpose: "password_reset",
    userId: user.id,
    code: randomBytes(8).toString("hex").slice(0, 6),
  });
  await db.update(authChallenges).set({
    verifiedAt: new Date(),
    expiresAt: new Date(Date.now() + 15 * 60 * 1000),
  }).where(eq(authChallenges.id, challenge.id));
  await db.update(authResetTokens).set({ usedAt: new Date() }).where(eq(authResetTokens.tokenHash, tokenHash));
  return ok(res);
});

router.post("/auth/password/reset", async (req, res) => {
  if (!consumeRateLimit(req, "password-reset", 10, 60 * 60 * 1000)) {
    return fail(res, 429, "RATE_LIMITED", "Too many requests. Please wait before trying again.");
  }
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const passwordIssue = passwordError(password);
  if (passwordIssue) return fail(res, 400, "WEAK_PASSWORD", passwordIssue);

  const challenge = await currentChallenge(req);
  if (!challenge || challenge.purpose !== "password_reset" || !challenge.userId || !challenge.verifiedAt || challenge.expiresAt.getTime() <= Date.now()) {
    return fail(res, 403, "VERIFICATION_REQUIRED", "Verify your recovery code before resetting your password.");
  }
  const passwordHash = await hashPassword(password);
  await db.update(authUsers).set({ passwordHash, failedLoginAttempts: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(authUsers.id, challenge.userId));
  await db.delete(authSessions).where(eq(authSessions.userId, challenge.userId));
  await db.delete(authChallenges).where(eq(authChallenges.id, challenge.id));
  clearCookie(res, FLOW_COOKIE);
  clearCookie(res, SESSION_COOKIE);
  return ok(res, { redirectTo: "/login" });
});

router.get("/auth/google/start", (req, res) => {
  if (!consumeRateLimit(req, "google-signin", 15, 15 * 60 * 1000)) {
    return fail(res, 429, "RATE_LIMITED", "Too many sign-in attempts. Please wait and try again.");
  }
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET || !redirectUri) {
    return fail(res, 503, "PROVIDER_NOT_CONFIGURED", "Google sign-in is not configured yet.");
  }
  const state = randomBytes(24).toString("base64url");
  setCookie(res, "zeptron_google_state", state, 10 * 60 * 1000);
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");
  return ok(res, { authorizationUrl: url.toString() });
});

router.get("/auth/google/callback", async (req, res) => {
  const stateCookie = req.cookies?.zeptron_google_state;
  clearCookie(res, "zeptron_google_state");
  if (!stateCookie || typeof req.query.state !== "string" || req.query.state !== stateCookie) {
    return res.redirect("/login?authError=GOOGLE_STATE_INVALID");
  }
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  if (!code || !clientId || !clientSecret || !redirectUri) {
    return res.redirect("/login?authError=GOOGLE_NOT_CONFIGURED");
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenResponse.ok) return res.redirect("/login?authError=GOOGLE_SIGNIN_FAILED");
  const tokenPayload = await tokenResponse.json() as { access_token?: string };
  if (!tokenPayload.access_token) return res.redirect("/login?authError=GOOGLE_SIGNIN_FAILED");
  const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenPayload.access_token}` },
  });
  if (!profileResponse.ok) return res.redirect("/login?authError=GOOGLE_SIGNIN_FAILED");
  const profile = await profileResponse.json() as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!profile.sub || !profile.email || !profile.email_verified) {
    return res.redirect("/login?authError=GOOGLE_EMAIL_UNVERIFIED");
  }

  const [linkedUser] = await db.select().from(authUsers).where(eq(authUsers.googleSubject, profile.sub)).limit(1);
  if (linkedUser) {
    await createSession(res, linkedUser.id, true);
    return res.redirect(redirectForRole(linkedUser.role));
  }
  const [emailUser] = await db.select().from(authUsers).where(eq(authUsers.email, profile.email.toLowerCase())).limit(1);
  if (emailUser) {
    return res.redirect("/login?authError=ACCOUNT_LINK_REQUIRED");
  }

  const userId = randomUUID();
  await db.insert(authUsers).values({
    id: userId,
    email: profile.email.toLowerCase(),
    fullName: profile.name?.trim() || profile.email.split("@")[0],
    googleSubject: profile.sub,
    emailVerified: true,
    role: "customer",
  });
  await createSession(res, userId, true);
  return res.redirect("/shop/");
});

router.post("/auth/logout", async (req, res) => {
  const rawToken = req.cookies?.[SESSION_COOKIE];
  if (typeof rawToken === "string") {
    await db.delete(authSessions).where(eq(authSessions.tokenHash, digest(rawToken)));
  }
  clearCookie(res, SESSION_COOKIE);
  clearCookie(res, FLOW_COOKIE);
  return ok(res);
});

router.get("/auth/me", async (req, res) => {
  const user = await userFromSession(req);
  if (!user) return fail(res, 401, "NOT_AUTHENTICATED", "Sign in to continue.");
  return ok(res, {
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      permissions: user.permissions,
    },
  });
});

export default router;
