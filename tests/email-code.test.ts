import { readFileSync } from "node:fs";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { EMAIL_CODE_LIMITS, cleanEmail, emailCodeReady, sendEmailCode, userFromEmailCode } from "@/lib/services/email-code";

const EMAIL = "asha@code.test";
const mine = { email: { endsWith: "@code.test", mode: "insensitive" as const } };
const clear = async () => {
  await prisma.verificationToken.deleteMany({ where: { identifier: { startsWith: "email-code:" } } });
  await prisma.user.deleteMany({ where: mine });
};

/** Answers like Amplify's sign-in service. The answers were copied from its local version. */
let answer: { status: number; body: unknown };
const calls: { url: string; init: RequestInit }[] = [];
const good = (email = EMAIL, emailVerified: unknown = true) => ({ status: 200, body: { token: "t", user: { email, emailVerified } } });

beforeEach(async () => {
  await clear();
  calls.length = 0;
  answer = { status: 200, body: { success: true } };
  vi.stubEnv("AMPLIFY_BACKEND_URL", "https://backend.example/");
  vi.stubEnv("AMPLIFY_BACKEND_PUBLISHABLE_KEY", "hpk_test");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Response.json(answer.body, { status: answer.status });
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });
afterAll(clear);

it("asks Amplify to send a code, with the key and a clean address", async () => {
  expect(await sendEmailCode("  Asha@Code.test ")).toBeNull();
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe("https://backend.example/auth/email-otp/send-verification-otp");
  expect(calls[0].init.headers).toMatchObject({ apikey: "hpk_test" });
  expect(JSON.parse(String(calls[0].init.body))).toEqual({ email: EMAIL, type: "sign-in" });
  expect(await prisma.user.count({ where: mine })).toBe(0);
});

it("refuses a wrong address, and is off without Amplify", async () => {
  expect(cleanEmail("nope")).toBeNull();
  expect(await sendEmailCode("a@b")).toBe("BAD_EMAIL");
  vi.stubEnv("AMPLIFY_BACKEND_URL", "");
  expect(emailCodeReady()).toBe(false);
  expect(await sendEmailCode(EMAIL)).toBe("UNAVAILABLE");
  expect((await userFromEmailCode(EMAIL, "123456")).problem).toBe("UNAVAILABLE");
  expect(calls).toHaveLength(0);
});

it("limits codes for one address, and for the whole site", async () => {
  for (let i = 0; i < EMAIL_CODE_LIMITS.perAddressAnHour; i++) expect(await sendEmailCode(EMAIL)).toBeNull();
  expect(await sendEmailCode(EMAIL)).toBe("TOO_MANY");
  expect(await sendEmailCode("other@code.test")).toBeNull();

  const fill = (n: number) => prisma.verificationToken.createMany({
    data: Array.from({ length: n }, (_, i) => ({ identifier: `email-code:fill${i}@code.test`, token: crypto.randomUUID(), expires: new Date(Date.now() + 3_600_000) })),
  });
  await clear();
  await fill(EMAIL_CODE_LIMITS.perDayForNewAddresses);
  await prisma.user.create({ data: { email: "Known@code.test" } });
  expect(await sendEmailCode(EMAIL)).toBe("TOO_MANY");
  expect(await sendEmailCode("known@code.test")).toBeNull(); // the rest of the day is kept for people with an account
  await fill(EMAIL_CODE_LIMITS.perDay);
  expect(await sendEmailCode("known@code.test")).toBe("TOO_MANY");
});

it("creates one user for a new address, and finds the same one again", async () => {
  answer = good();
  const first = await userFromEmailCode("Asha@code.test", " 123 456 ");
  expect(JSON.parse(String(calls[0].init.body))).toEqual({ email: EMAIL, otp: "123456" });
  expect(first.user).toMatchObject({ email: EMAIL, name: null, isSuperAdmin: false });
  expect(first.user?.emailVerified).toBeInstanceOf(Date);
  expect((await userFromEmailCode(EMAIL, "654321")).user?.id).toBe(first.user?.id);
  expect(await prisma.user.count({ where: mine })).toBe(1);
});

it("signs in to the same account that was made with Google", async () => {
  const google = await prisma.user.create({ data: { email: "Asha@Code.test", name: "Asha", accounts: { create: { type: "oidc", provider: "google", providerAccountId: "code-test-1" } } } });
  answer = good();
  expect((await userFromEmailCode(EMAIL, "123456")).user).toMatchObject({ id: google.id, name: "Asha" });
});

it("never signs anyone in unless Amplify clearly confirms this address", async () => {
  const cases: [unknown, number, string][] = [
    [{ code: "INVALID_OTP" }, 400, "WRONG_CODE"], [{ code: "OTP_EXPIRED" }, 400, "EXPIRED"], [{ code: "TOO_MANY_ATTEMPTS" }, 403, "LOCKED"],
    [{}, 429, "TOO_MANY"], [{}, 500, "UNAVAILABLE"], [{}, 200, "UNAVAILABLE"], [null, 200, "UNAVAILABLE"], [{ twoFactorRedirect: true }, 200, "UNAVAILABLE"],
    [good("someone@else.test").body, 200, "UNAVAILABLE"], [good(EMAIL, false).body, 200, "UNAVAILABLE"], [good(EMAIL, "yes").body, 200, "UNAVAILABLE"],
  ];
  for (const [body, status, problem] of cases) {
    answer = { status, body };
    expect(await userFromEmailCode(EMAIL, "123456"), JSON.stringify(body)).toEqual({ problem });
  }
  calls.length = 0;
  for (const code of ["", "12345", "1234567", "abcdef", null]) expect((await userFromEmailCode(EMAIL, code)).problem).toBe("WRONG_CODE");
  expect(calls).toHaveLength(0);
  vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
  expect((await userFromEmailCode(EMAIL, "123456")).problem).toBe("UNAVAILABLE");
  expect(await prisma.user.count({ where: mine })).toBe(0);
});

it("turns on codes in Amplify's settings, but not password registration", () => {
  const text = readFileSync("amplify.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, "");
  const { auth } = JSON.parse(text).backend;
  expect(auth.appName).toBe("EventsPro");
  expect(auth.plugins.emailOtp).toEqual({ enabled: true, otpLength: 6, expiresIn: 600 });
  expect(auth.emailAndPassword.disableSignUp).toBe(true);
});
