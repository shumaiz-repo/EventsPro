import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { guestBase, slugFromHost, slugProblem } from "@/lib/address";
import { requireAccess } from "@/lib/access";
import { listInvitations } from "@/lib/services/invitations";
import * as functionsRoute from "@/app/api/functions/route";
import * as functionRoute from "@/app/api/functions/[id]/route";
import { GET as addressCheck } from "@/app/api/address-check/route";
import * as guestsRoute from "@/app/api/guests/route";
import { prisma } from "@/lib/db";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

beforeEach(() => {
  vi.stubEnv("AUTH_URL", "https://app.example.in");
  vi.stubEnv("ROOT_DOMAIN", "example.in");
});
afterEach(() => vi.unstubAllEnvs());

const visit = (host: string, path: string, method = "GET") => proxy(new NextRequest(`https://${host}${path}`, { method, headers: { host } }));

describe("event addresses", () => {
  it("checks names", () => {
    expect(slugProblem("xyzmarriage")).toBeNull();
    expect(slugProblem("sara-omar-2027")).toBeNull();
    for (const bad of ["ab", "a".repeat(41), "-abc", "abc-", "xn--abc", "a.b.c", "Sara", "شادي", "app", "mail", "www"]) expect(slugProblem(bad)).not.toBeNull();
  });

  it("finds the event name in the host only under our domain", () => {
    expect(slugFromHost("xyz.example.in")).toBe("xyz");
    for (const h of ["app.example.in", "example.in", "xyzexample.in", "xyz.example.in.evil.com", "preview.vercel.app", null]) expect(slugFromHost(h)).toBeNull();
    vi.stubEnv("ROOT_DOMAIN", "");
    expect(slugFromHost("xyz.example.in")).toBeNull();
    expect(guestBase("xyz")).toBe("https://app.example.in");
  });

  it("shows only guest pages there and sends the rest to the main address", () => {
    expect(visit("app.example.in", "/f/1").headers.get("x-middleware-next")).toBe("1");
    expect(visit("xyz.example.in", "/rsvp/token").headers.get("x-middleware-next")).toBe("1");
    expect(visit("xyz.example.in", "/api/rsvp/token", "POST").headers.get("x-middleware-next")).toBe("1");
    expect(visit("xyz.example.in", "/").headers.get("x-middleware-rewrite")).toBe("https://xyz.example.in/e/xyz");
    expect(visit("xyz.example.in", "/f/1?tab=plan").headers.get("location")).toBe("https://app.example.in/f/1?tab=plan");
    expect(visit("xyz.example.in", "/api/auth/signin").headers.get("location")).toBe("https://app.example.in/api/auth/signin");
    expect(visit("xyz.example.in", "/api/guests", "POST").status).toBe(404);
    expect(new URL(visit("xyz.example.in", "//evil.com").headers.get("location")!).host).toBe("app.example.in");
  });

  it("gives each name to one event and uses it in guest links", async () => {
    await resetDb();
    signInAs(await makeUser(ADMIN_EMAIL, "Super Admin"));
    const create = async () => (await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).json.id as string;
    const [a, b] = [await create(), await create()];
    const name = (id: string, slug: string) => call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id }, body: { slug } });
    expect((await name(a, " XyzMarriage ")).status).toBe(200);
    expect(await name(b, "xyzmarriage")).toMatchObject({ status: 409, json: { code: "ADDRESS_TAKEN" } });
    expect((await name(b, "admin")).status).toBe(422);

    await call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id: a }, body: { isListFinalized: true } });
    const main = await prisma.subFunction.findFirstOrThrow({ where: { functionId: a, isMain: true } });
    await call(guestsRoute.POST, { method: "POST", url: `/x?functionId=${a}`, body: { name: "Sara", phone: "9000000001", subFunctionIds: [main.id] } });
    const link = async () => (await listInvitations(await requireAccess(a), { show: "ALL", page: 1 })).guests[0].link;
    expect(await link()).toMatch(/^https:\/\/xyzmarriage\.example\.in\/rsvp\//);
    const check = async (domain: string) => (await addressCheck(new Request(`http://x/api/address-check?domain=${domain}`))).status;
    expect(await check("xyzmarriage.example.in")).toBe(200);
    for (const bad of ["other.example.in", "example.in", "app.example.in", "xyzmarriage.evil.com", ""]) expect(await check(bad)).toBe(404);
    expect((await name(a, "")).status).toBe(200);
    expect(await check("xyzmarriage.example.in")).toBe(200); // links already sent
    expect(await link()).toMatch(/^https:\/\/app\.example\.in\/rsvp\//);
  });
});
