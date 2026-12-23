import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as functionsRoute from "@/app/api/functions/route";
import * as functionRoute from "@/app/api/functions/[id]/route";
import * as registerRoute from "@/app/api/register/route";
import * as customerRoute from "@/app/api/site/customers/[id]/route";
import { prisma } from "@/lib/db";
import { countWaiting, listCustomers } from "@/lib/services/customers";
import { proxy } from "@/proxy";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

const FORM = { name: "Sara", phone: "+971 50 123 4567", city: "Dubai", eventType: "WEDDING", expectedGuests: "300", message: "", requestedPlan: "PRO", acceptTerms: true };
let admin: { id: string };
let sara: { id: string };

beforeEach(async () => {
  await resetDb();
  admin = await makeUser(ADMIN_EMAIL);
  sara = await makeUser("sara@test.local", "Sara");
});
afterEach(() => vi.unstubAllEnvs());

const register = (body: object = {}) => call(registerRoute.POST, { method: "POST", url: "/x", body: { ...FORM, ...body } });
const decide = (id: string, body: object) => call(customerRoute.PATCH, { method: "PATCH", url: "/x", params: { id }, body: { planKey: "PRO", maxEvents: "", decisionNote: "", adminNote: "", ...body } });
const create = () => call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING });
const mine = () => prisma.customer.findUniqueOrThrow({ where: { userId: sara.id }, include: { subscription: true } });

describe("registration", () => {
  it("waits for approval, then lets the customer create events on their plan", async () => {
    signInAs(sara);
    expect((await create()).status).toBe(403);
    expect((await register()).json).toEqual({ status: "PENDING" });
    expect((await create()).status).toBe(403);
    const c = await mine();
    expect(c).toMatchObject({ phone: "+971501234567", expectedGuests: 300, message: null, subscription: null });

    signInAs(admin);
    expect(await countWaiting()).toBe(1);
    expect((await decide(c.id, { status: "ACTIVE", maxEvents: "2", adminNote: "Cousin" })).status).toBe(200);
    const [row] = await listCustomers();
    expect(row).toMatchObject({ status: "ACTIVE", planKey: "PRO", email: "sara@test.local", events: 0 });
    expect(row.whatsAppUrl).toMatch(/^https:\/\/wa\.me\/971501234567\?text=Hello%20Sara/);
    expect(row.whatsAppUrl).not.toContain("Cousin");

    signInAs(sara);
    const id = (await create()).json.id as string;
    expect(await prisma.eventFunction.findUniqueOrThrow({ where: { id } })).toMatchObject({ planKey: "PRO" });
    expect(await prisma.membership.findFirstOrThrow({ where: { functionId: id } })).toMatchObject({ role: "OWNER", userId: sara.id });
    expect((await create()).status).toBe(200);
    expect((await create()).status).toBe(403); // two events
    expect((await register()).status).toBe(409); // cannot go back to waiting

    // The site's own AI keys cost the site owner money.
    const ai = () => call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id }, body: { aiEnabled: true } });
    expect((await ai()).status).toBe(403);
    signInAs(admin);
    expect((await ai()).status).toBe(200);
  });

  it("applies a new plan to the customer's own events only, and pausing stops new events", async () => {
    signInAs(sara);
    await register();
    const { id } = await mine();
    signInAs(admin);
    const other = (await create()).json.id as string;
    await decide(id, { status: "ACTIVE" });
    signInAs(sara);
    const own = (await create()).json.id as string;
    signInAs(admin);
    await decide(id, { status: "ACTIVE", planKey: "LITE" });
    const plan = async (e: string) => (await prisma.eventFunction.findUniqueOrThrow({ where: { id: e } })).planKey;
    expect([await plan(own), await plan(other)]).toEqual(["LITE", "PRO"]);
    await decide(id, { status: "PAUSED", planKey: "LITE" });
    signInAs(sara);
    expect((await create()).status).toBe(403);
    expect((await call(functionRoute.GET, { url: "/x", params: { id: own } })).status).toBe(200);
    expect((await register()).status).toBe(409);
  });

  it("can be sent again after it was declined", async () => {
    signInAs(sara);
    await register();
    const { id } = await mine();
    signInAs(admin);
    await decide(id, { status: "DECLINED", decisionNote: "Which event?" });
    signInAs(sara);
    expect((await create()).status).toBe(403);
    await register({ message: "My sister's wedding" });
    expect(await mine()).toMatchObject({ id, status: "PENDING", message: "My sister's wedding", decisionNote: null });
  });

  it("checks the form and who is asking", async () => {
    expect((await register()).status).toBe(401);
    signInAs(sara);
    for (const bad of [{ phone: "0501234567" }, { phone: "+97" }, { name: " " }, { acceptTerms: false }, { eventType: "X" }, { requestedPlan: "X" }]) expect((await register(bad)).status, JSON.stringify(bad)).toBe(422);
    await register({ status: "ACTIVE", maxEvents: 99, userId: admin.id });
    const c = await mine();
    expect(c).toMatchObject({ status: "PENDING", maxEvents: null });
    expect((await decide(c.id, { status: "ACTIVE" })).status).toBe(403);
    await expect(listCustomers()).rejects.toThrow("Only the site owner");
    signInAs(admin);
    expect((await register()).status).toBe(403);
    expect((await decide("nobody", { status: "ACTIVE" })).status).toBe(404);
    expect((await decide(c.id, { status: "ACTIVE", planKey: "X" })).status).toBe(422);
  });
});

it("sends each web address to the right page", () => {
  vi.stubEnv("AUTH_URL", "https://events.example.in");
  vi.stubEnv("PRODUCT_HOST", "eventspro.example.in");
  vi.stubEnv("REGISTER_HOST", "registerevents.example.in");
  const visit = (host: string, path: string, method = "GET") => proxy(new NextRequest(`https://${host}${path}`, { method, headers: { host } }));
  expect(visit("eventspro.example.in", "/").headers.get("x-middleware-rewrite")).toBe("https://eventspro.example.in/product");
  expect(visit("eventspro.example.in", "/privacy").headers.get("location")).toBe("https://events.example.in/privacy");
  expect(visit("registerevents.example.in", "/").headers.get("location")).toBe("https://events.example.in/register");
  expect(visit("registerevents.example.in", "/anything").headers.get("location")).toBe("https://events.example.in/register");
  expect(visit("eventspro.example.in", "/api/register", "POST").status).toBe(404);
  expect(visit("events.example.in", "/").headers.get("x-middleware-next")).toBe("1");
  vi.stubEnv("PRODUCT_HOST", "");
  expect(visit("eventspro.example.in", "/").headers.get("x-middleware-next")).toBe("1");
});
