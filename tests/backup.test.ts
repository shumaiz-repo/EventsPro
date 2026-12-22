import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as backupRoute from "@/app/api/backup/route";
import * as callbackRoute from "@/app/api/drive/callback/route";
import * as startRoute from "@/app/api/drive/start/route";
import * as functionsRoute from "@/app/api/functions/route";
import * as guestsRoute from "@/app/api/guests/route";
import { requireAccess } from "@/lib/access";
import { prisma } from "@/lib/db";
import { parseUpload, previewImport } from "@/lib/services/import";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
let functionId: string;
let admin: { id: string };
let main: { id: string; name: string };

beforeEach(async () => {
  vi.stubEnv("AUTH_GOOGLE_ID", "client");
  vi.stubEnv("AUTH_GOOGLE_SECRET", "hidden-secret");
  vi.stubEnv("AUTH_SECRET", "test-secret-0123456789");
  await resetDb();
  admin = await makeUser(ADMIN_EMAIL);
  signInAs(admin);
  functionId = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).json.id;
  main = await prisma.subFunction.findFirstOrThrow({ where: { functionId, isMain: true } });
  await prisma.functionEntitlement.deleteMany({ where: { functionId } });
  await prisma.eventFunction.update({ where: { id: functionId }, data: { planKey: "FREE" } });
  await call(guestsRoute.POST, { method: "POST", url: `/x?functionId=${functionId}`, body: { name: "=1+1 Sara", phone: "+971501234567", subFunctionIds: [main.id], gentsCount: 2, ladiesCount: 1, notes: "Near stage" } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const download = async () => {
  const res = await backupRoute.GET(new NextRequest(`http://x/api/backup?functionId=${functionId}`), { params: Promise.resolve({}) });
  return { res, body: Buffer.from(await res.arrayBuffer()) };
};

async function addHelper(role: "FUNCTION_MANAGER" | "CONTRIBUTOR" | "OWNER") {
  const u = await makeUser(`${role.toLowerCase()}@test.local`);
  await prisma.membership.create({ data: { functionId, userId: u.id, role, status: "APPROVED", displayName: role } });
  return u;
}

describe("Excel backup", () => {
  it("holds everything on the free plan, without secrets, and can be imported again", async () => {
    const g = await prisma.guest.findFirstOrThrow({ where: { functionId } });
    await prisma.guest.update({ where: { id: g.id }, data: { rsvpToken: "SECRET-TOKEN", passToken: "SECRET-PASS", rsvpStatus: "YES", rsvpHeadcount: 3, preferences: { allergies: "Nuts" } } });
    await prisma.guestMessage.create({ data: { functionId, guestId: g.id, direction: "IN", kind: "MESSAGE", channel: "WEB", body: "Best wishes\u0007 മംഗളം" } });
    await prisma.arrangement.create({ data: { functionId, guestId: g.id, type: "hotel", note: "Two rooms" } });
    await prisma.guest.create({ data: { functionId, name: "Removed Person", phoneRaw: "1", phoneE164: "1", phoneMatchKey: "1", addedByMembershipId: g.addedByMembershipId, deletedAt: new Date() } });

    const { res, body } = await download();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/demo-wedding-backup-\d{4}-\d\d-\d\d\.xlsx/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(body as unknown as ArrayBuffer);
    const all = wb.worksheets.flatMap((ws) => ws.getSheetValues().flatMap((r) => (Array.isArray(r) ? r : []))).map(String).join("|");
    for (const text of ["=1+1 Sara", "Allergies: Nuts", "Best wishes മംഗളം", "Two rooms", ADMIN_EMAIL, "Crescent Auditorium"]) expect(all).toContain(text);
    expect(all).not.toMatch(/SECRET|Removed Person/);
    expect(wb.getWorksheet("Guests")!.getCell("A2").type).toBe(ExcelJS.ValueType.String); // not a formula

    const access = await requireAccess(functionId);
    const again = async () => (await previewImport(access, await parseUpload("b.xlsx", body))).rows;
    expect((await again())[0].status).toBe("DUPLICATE");
    await prisma.guest.deleteMany({ where: { functionId } });
    expect((await again())[0]).toMatchObject({ status: "READY", name: "=1+1 Sara", invitedTo: [main.name], headcount: 3, gents: 2, ladies: 1, notes: "Near stage" });
  });

  it("is only for the organiser", async () => {
    for (const role of ["FUNCTION_MANAGER", "CONTRIBUTOR"] as const) {
      signInAs(await addHelper(role));
      expect((await download()).res.status).toBe(403);
      expect((await call(startRoute.POST, { method: "POST", url: `/x?functionId=${functionId}` })).status).toBe(403);
    }
    signInAs(await makeUser("stranger@test.local"));
    expect((await download()).res.status).toBe(404);
    signInAs(null);
    expect((await download()).res.status).toBe(401);
    signInAs(await addHelper("OWNER"));
    expect((await download()).res.status).toBe(200);
  });
});

describe("Google Drive backup", () => {
  const start = async () => {
    const r = await call(startRoute.POST, { method: "POST", url: `/x?functionId=${functionId}` });
    const url = new URL(r.headers.get("location")!);
    const set = r.headers.get("set-cookie")!;
    return { url, set, state: url.searchParams.get("state")!, cookie: set.split(";")[0] };
  };
  const finish = async (query: Record<string, string>, cookie: string) => {
    const res = await callbackRoute.GET(new NextRequest(`http://x/api/drive/callback?${new URLSearchParams(query)}`, { headers: { cookie } }), { params: Promise.resolve({}) });
    return res.headers.get("location")!;
  };
  /** Plays Google. `fail` answers one step with an error. */
  function mockGoogle(opts: { scope?: string; folder?: boolean; fail?: { step: string; status: number; body: string } } = {}) {
    const calls: { step: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      const url = String(input);
      const step = url.includes("/token") ? "token" : url.includes("uploadType") ? "start" : url.includes("upload_id") ? "upload" : init.method === "POST" ? "folder" : "find";
      calls.push({ step, init });
      if (opts.fail?.step === step) return new Response(opts.fail.body, { status: opts.fail.status });
      if (step === "token") return Response.json({ access_token: "once", scope: opts.scope ?? SCOPE });
      if (step === "find") return Response.json({ files: opts.folder ? [{ id: "old-folder" }] : [] });
      if (step === "folder") return Response.json({ id: "new-folder" });
      if (step === "start") return new Response(null, { status: 200, headers: { location: "https://www.googleapis.com/upload/drive/v3/files?upload_id=1" } });
      return Response.json({ id: "f", webViewLink: "https://drive.google.com/file/d/f/view" });
    }));
    return calls;
  }

  it("asks Google only for files the app makes, then saves the file and remembers when", async () => {
    const s = await start();
    expect(s.url.origin + s.url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(s.url.searchParams)).toMatchObject({ scope: SCOPE, access_type: "online", redirect_uri: "https://eventspro.example/api/drive/callback", login_hint: ADMIN_EMAIL });
    expect(s.set).toMatch(/HttpOnly/i);
    expect(s.set).toMatch(/Secure/i);
    expect(s.set).not.toContain(functionId);

    const calls = mockGoogle();
    expect(await finish({ code: "c", state: s.state }, s.cookie)).toBe(`https://eventspro.example/f/${functionId}/settings?tab=backup&drive=saved`);
    expect(calls.map((c) => c.step)).toEqual(["token", "find", "folder", "start", "upload"]);
    expect(JSON.parse(String(calls[3].init.body))).toMatchObject({ parents: ["new-folder"], name: expect.stringMatching(/^Demo Wedding backup .*\.xlsx$/) });
    const rows = await parseUpload("b.xlsx", Buffer.from(calls[4].init.body as Uint8Array));
    expect(rows[1][0]).toBe("=1+1 Sara");
    const fn = await prisma.eventFunction.findUniqueOrThrow({ where: { id: functionId } });
    expect(fn).toMatchObject({ driveBackupUrl: "https://drive.google.com/file/d/f/view", driveBackupAt: expect.any(Date) });
    expect(JSON.stringify(await prisma.account.findMany())).not.toContain("once");
  });

  it("uses the same folder next time", async () => {
    const s = await start();
    const calls = mockGoogle({ folder: true });
    await finish({ code: "c", state: s.state }, s.cookie);
    expect(calls.map((c) => c.step)).not.toContain("folder");
  });

  it("explains what went wrong and never claims a backup that failed", async () => {
    const cases = [
      ["not-allowed", { scope: "openid" }],
      ["full", { fail: { step: "start", status: 403, body: '{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}' } }],
      ["off", { fail: { step: "find", status: 403, body: '{"error":{"details":[{"reason":"SERVICE_DISABLED"}]}}' } }],
      ["failed", { fail: { step: "upload", status: 500, body: "" } }],
    ] as const;
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [result, opts] of cases) {
      const s = await start();
      mockGoogle(opts);
      expect(await finish({ code: "c", state: s.state }, s.cookie)).toContain(`drive=${result}`);
    }
    const s = await start();
    const calls = mockGoogle();
    expect(await finish({ error: "access_denied", state: s.state }, s.cookie)).toContain("drive=cancelled");
    expect(calls).toHaveLength(0);
    expect((await prisma.eventFunction.findUniqueOrThrow({ where: { id: functionId } })).driveBackupAt).toBeNull();
  });

  it("ignores answers it did not ask for", async () => {
    const s = await start();
    const calls = mockGoogle();
    expect(await finish({ code: "c", state: "wrong" }, s.cookie)).toContain("/?drive=expired");
    expect(await finish({ code: "c", state: s.state }, "")).toContain("/?drive=expired");
    signInAs(await addHelper("OWNER")); // someone else signed in on this browser meanwhile
    expect(await finish({ code: "c", state: s.state }, s.cookie)).toContain("drive=expired");
    signInAs(null);
    expect(await finish({ code: "c", state: s.state }, s.cookie)).toBe("https://eventspro.example/");
    expect(calls).toHaveLength(0);
  });
});
