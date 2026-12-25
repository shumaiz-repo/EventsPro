import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";

// Amplify makes, emails and checks the code. EventsPro only asks it, and keeps its own users and sessions.
// Amplify sends about 100 sign-in emails a day for the whole AWS account, so the limits below protect them.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export const EMAIL_CODE_LIMITS = { perAddressAnHour: 5, perDay: 90, perDayForNewAddresses: 60 };

const backend = () => {
  const url = process.env.AMPLIFY_BACKEND_URL?.trim().replace(/\/+$/, "");
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim();
  return url && key ? { url, key } : null;
};

/** Amplify sets both values when it runs the site. Elsewhere the option is not shown. */
export const emailCodeReady = () => !!backend();

export type EmailCodeProblem = "BAD_EMAIL" | "TOO_MANY" | "WRONG_CODE" | "EXPIRED" | "LOCKED" | "UNAVAILABLE";

export const EMAIL_CODE_MESSAGES: Record<EmailCodeProblem, string> = {
  BAD_EMAIL: "Check the email address.",
  TOO_MANY: "Too many codes were asked for. Try again later, or continue with Google.",
  WRONG_CODE: "That code is not right. Check the newest email, or ask for a new code.",
  EXPIRED: "That code is too old. Ask for a new one.",
  LOCKED: "Too many wrong tries. Ask for a new code.",
  UNAVAILABLE: "Email codes are not working right now. Try again in a minute, or continue with Google.",
};

const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export function cleanEmail(value: unknown): string | null {
  const r = emailSchema.safeParse(value);
  return r.success ? r.data : null;
}

async function ask(path: string, body: object): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const b = backend();
  if (!b) return null;
  try {
    const res = await fetch(`${b.url}/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: b.key },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const data: unknown = await res.json().catch(() => null);
    return { status: res.status, data: data && typeof data === "object" ? (data as Record<string, unknown>) : {} };
  } catch (e) {
    console.error("Email code: Amplify did not answer.", e instanceof Error ? e.name : "");
    return null;
  }
}

const findByEmail = (email: string) => prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, orderBy: { createdAt: "asc" } });

/** Emails a new code. Returns what went wrong, or null. */
export async function sendEmailCode(value: unknown): Promise<EmailCodeProblem | null> {
  const email = cleanEmail(value);
  if (!email) return "BAD_EMAIL";
  if (!emailCodeReady()) return "UNAVAILABLE";

  // Each request is remembered for a day in Auth.js's own table, which nothing else uses here.
  const identifier = `email-code:${email}`;
  const now = Date.now();
  await prisma.verificationToken.deleteMany({ where: { identifier: { startsWith: "email-code:" }, expires: { lt: new Date(now) } } });
  const [lastHour, today, known] = await Promise.all([
    prisma.verificationToken.count({ where: { identifier, expires: { gt: new Date(now + DAY - HOUR) } } }),
    prisma.verificationToken.count({ where: { identifier: { startsWith: "email-code:" } } }),
    findByEmail(email),
  ]);
  // The last part of the day's emails is kept for people who already have an account.
  const dayLimit = known ? EMAIL_CODE_LIMITS.perDay : EMAIL_CODE_LIMITS.perDayForNewAddresses;
  if (lastHour >= EMAIL_CODE_LIMITS.perAddressAnHour || today >= dayLimit) return "TOO_MANY";
  await prisma.verificationToken.create({ data: { identifier, token: randomUUID(), expires: new Date(now + DAY) } });

  const res = await ask("/email-otp/send-verification-otp", { email, type: "sign-in" });
  if (res?.status === 200) return null;
  if (res?.status === 429) return "TOO_MANY";
  if (res?.data.code === "INVALID_EMAIL") return "BAD_EMAIL";
  if (res) console.error("Email code: not sent.", res.status, res.data.code);
  return "UNAVAILABLE";
}

/** Checks the code with Amplify and returns the EventsPro user with that address. A new address gets a new user. */
export async function userFromEmailCode(value: unknown, codeValue: unknown) {
  const email = cleanEmail(value);
  if (!email) return { problem: "BAD_EMAIL" as const };
  const otp = String(codeValue ?? "").replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(otp)) return { problem: "WRONG_CODE" as const };

  const res = await ask("/sign-in/email-otp", { email, otp });
  if (res?.status !== 200) {
    const code = res?.data.code;
    if (code === "INVALID_OTP") return { problem: "WRONG_CODE" as const };
    if (code === "OTP_EXPIRED") return { problem: "EXPIRED" as const };
    if (code === "TOO_MANY_ATTEMPTS") return { problem: "LOCKED" as const };
    if (res?.status === 429) return { problem: "TOO_MANY" as const };
    if (res) console.error("Email code: not checked.", res.status, code);
    return { problem: "UNAVAILABLE" as const };
  }
  // Only a clear yes for this very address counts.
  const confirmed = res.data.user as { email?: unknown; emailVerified?: unknown } | undefined;
  if (cleanEmail(confirmed?.email) !== email || confirmed?.emailVerified !== true) return { problem: "UNAVAILABLE" as const };

  const known = await findByEmail(email);
  const user = known
    ? known.emailVerified ? known : await prisma.user.update({ where: { id: known.id }, data: { emailVerified: new Date() } })
    : await prisma.user.upsert({ where: { email }, update: {}, create: { email, emailVerified: new Date() } });
  return { user };
}
