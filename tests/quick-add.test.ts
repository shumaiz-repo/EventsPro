import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import * as functionsRoute from "@/app/api/functions/route";
import * as functionRoute from "@/app/api/functions/[id]/route";
import * as guestRoute from "@/app/api/guests/[id]/route";
import * as checkRoute from "@/app/api/guests/bulk/check/route";
import * as commitRoute from "@/app/api/guests/bulk/commit/route";
import * as linksRoute from "@/app/api/self-add-links/route";
import * as linkRoute from "@/app/api/self-add-links/[id]/route";
import * as selfAddRoute from "@/app/api/self-add/[token]/route";
import * as dismissRoute from "@/app/api/guest-requests/dismiss/route";
import * as assistantRoute from "@/app/api/assistant/route";
import { getSelfAddForm, listWaiting } from "@/lib/services/requests";
import { requireAccess } from "@/lib/access";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

// The AI service is replaced, so tests send nothing and cost nothing.
const ai = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@anthropic-ai/sdk", async (original) => {
  const real = (await original()) as { default: object };
  class Fake {
    beta = { messages: { create: ai.create } };
  }
  Object.setPrototypeOf(Fake, real.default); // keeps the error classes
  return { ...real, default: Fake };
});

type User = Awaited<ReturnType<typeof makeUser>>;
let admin: User;
let fnId: string;
let mainId: string;
let nikahId: string;

const q = (path: string) => `${path}?functionId=${fnId}`;
const row = (name: string, phone: string, extra: object = {}) => ({ name, phone, subFunctionIds: [mainId], ...extra });
const check = (rows: object[]) => call(checkRoute.POST, { method: "POST", url: q("/x"), body: { rows } });
const commit = (rows: object[]) => call(commitRoute.POST, { method: "POST", url: q("/x"), body: { rows } });

async function addMember(email: string, extra: object = {}) {
  const user = await makeUser(email);
  await prisma.membership.create({ data: { functionId: fnId, userId: user.id, role: "CONTRIBUTOR", status: "APPROVED", displayName: user.name!, ...extra } });
  return user;
}

beforeEach(async () => {
  await resetDb();
  admin = await makeUser(ADMIN_EMAIL, "Super Admin");
  signInAs(admin);
  fnId = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).json.id;
  const subs = await prisma.subFunction.findMany({ where: { functionId: fnId } });
  mainId = subs.find((s) => s.isMain)!.id;
  nikahId = subs.find((s) => s.name === "Nikah")!.id;
});

describe("review screen", () => {
  it("checks without saving, then saves only good rows", async () => {
    await commit([row("Rasheed", "9000000001")]);
    const rows = [
      row("Rasheed K", "+91 90000 00001"),
      row("Suhra", "9000000002", { subFunctionIds: [mainId, nikahId], gents: 1, ladies: 2, category: "Friends" }),
      row("No Number", ""),
      row("Suhra again", "9000000002"),
      row("Nowhere", "9000000009", { subFunctionIds: [] }),
      row("Half", "9000000008", { headcount: "2.5" }),
    ];
    const c = await check(rows);
    expect(c.json.rows.map((r: { status: string }) => r.status)).toEqual(["DUPLICATE", "READY", "ERROR", "DUPLICATE", "ERROR", "ERROR"]);
    expect(c.json.rows[0].duplicateOf.name).toBe("Rasheed");
    expect(await prisma.guest.count()).toBe(1);

    const s = await commit(rows);
    expect(s.json).toMatchObject({ added: 1, addedRows: [3] });
    const g = await prisma.guest.findFirstOrThrow({ where: { name: "Suhra" }, include: { subFunctions: true } });
    expect(g.expectedHeadcount).toBe(3);
    expect(g.subFunctions).toHaveLength(2);
  });

  it("adds a duplicate or a guest without a number only when asked", async () => {
    await commit([row("Rasheed", "9000000001")]);
    const s = await commit([row("Rasheed K", "9000000001", { addAnyway: true }), row("Mariyam", "", { noPhone: true }), row("Khadeeja", "", { noPhone: true })]);
    expect(s.json.added).toBe(3);
    // Two guests without a number are not duplicates of each other, but the same name is.
    const again = await check([row("mariyam", "", { noPhone: true }), row("Mari%", "", { noPhone: true })]);
    expect(again.json.rows.map((r: { status: string }) => r.status)).toEqual(["DUPLICATE", "READY"]);
  });

  it("lets a guest without a number be edited, and given one later", async () => {
    await commit([row("Mariyam", "", { noPhone: true })]);
    const g = await prisma.guest.findFirstOrThrow({ where: { name: "Mariyam" } });
    const patch = (body: object) => call(guestRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: g.id }, body });
    expect((await patch({ phone: "", notes: "Aunt" })).status).toBe(200);
    expect((await patch({ phone: "9000000007" })).status).toBe(200);
    expect((await patch({ phone: "" })).status).toBe(422);
    expect((await prisma.guest.findUniqueOrThrow({ where: { id: g.id } })).phoneRaw).toBe("9000000007");
  });

  it("does not tell a restricted helper about a guest someone else added without a number", async () => {
    await commit([row("Mariyam", "", { noPhone: true })]);
    signInAs(await addMember("helper@test.local", { canBrowseAllGuests: false, canSearchExistingByName: false }));
    expect((await check([row("Mariyam", "", { noPhone: true })])).json.rows[0].status).toBe("READY");
  });

  it("is closed to outsiders, and to helpers once the list is final", async () => {
    const helper = await addMember("helper@test.local");
    signInAs(await makeUser("stranger@test.local"));
    expect((await commit([row("X Y", "9000000001")])).status).toBeGreaterThanOrEqual(403);
    await prisma.eventFunction.update({ where: { id: fnId }, data: { isListFinalized: true } });
    signInAs(helper);
    expect((await commit([row("X Y", "9000000001")])).status).toBe(403);
    expect(await prisma.guest.count()).toBe(0);
  });
});

describe("add yourself", () => {
  async function newLink() {
    const r = await call(linksRoute.POST, { method: "POST", url: q("/x"), body: { label: "Group", subFunctionIds: [nikahId], categoryId: "", expiresAt: "" } });
    expect(r.json.link.url).toContain("https://eventspro.example/add-me/");
    return { id: r.json.link.id as string, token: r.json.link.url.split("/").pop() as string };
  }
  const submit = (token: string, body: object) => call(selfAddRoute.POST, { method: "POST", url: "/x", params: { token }, body });
  const waiting = async () => listWaiting(await requireAccess(fnId));

  it("waits for approval, then becomes a guest once", async () => {
    const { token } = await newLink();
    signInAs(null);
    expect((await submit(token, { name: "Rasheed", phone: "9000000001", gentsCount: "2", ladiesCount: "1", kidsCount: "" })).status).toBe(200);
    expect(await prisma.guest.count()).toBe(0);

    signInAs(admin);
    const [w] = await waiting();
    expect(w).toMatchObject({ name: "Rasheed", headcount: 3, subFunctionIds: [nikahId] });
    const approve = row(w.name, w.phone, { gents: 2, ladies: 1, subFunctionIds: w.subFunctionIds, requestIds: [w.id] });
    expect((await commit([approve])).json.added).toBe(1);
    expect(await waiting()).toHaveLength(0);
    expect((await commit([{ ...approve, addAnyway: true }])).status).toBe(409);
    expect(await prisma.guest.count()).toBe(1);
  });

  it("never reveals the guest list", async () => {
    await commit([row("Secret Guest", "9000000001")]);
    const { token } = await newLink();
    signInAs(null);
    const known = await submit(token, { name: "Someone", phone: "9000000001" });
    const fresh = await submit(token, { name: "Someone", phone: "9000000002" });
    expect(known.json).toEqual(fresh.json);
    expect(JSON.stringify(await getSelfAddForm(token))).not.toMatch(/Secret|Nikah|Group|9000000001/);
  });

  it("rejects bad numbers and locations from other events, and ignores bots", async () => {
    const { token } = await newLink();
    const otherFn = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: { ...WEDDING, name: "Other" } })).json.id;
    const loc = await prisma.location.findFirstOrThrow({ where: { functionId: otherFn } });
    signInAs(null);
    expect((await submit(token, { name: "Rasheed", phone: "12345" })).status).toBe(422);
    expect((await submit(token, { name: "Rasheed", phone: "9000000001", locationId: loc.id })).status).toBeGreaterThanOrEqual(400);
    expect((await submit(token, { name: "Bot", phone: "9000000001", website: "spam" })).status).toBe(200);
    expect(await prisma.guestRequest.count()).toBe(0);
  });

  it("stops when the link is closed, expired, unknown or the list is final", async () => {
    const { id, token } = await newLink();
    const body = { name: "Rasheed", phone: "9000000001" };
    await call(linkRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id }, body: { revoked: true } });
    expect((await submit(token, body)).status).toBe(410);
    await prisma.selfAddLink.update({ where: { id }, data: { closedAt: null, expiresAt: new Date(Date.now() - 1000) } });
    expect((await submit(token, body)).status).toBe(410);
    await prisma.selfAddLink.update({ where: { id }, data: { expiresAt: null } });
    await prisma.eventFunction.update({ where: { id: fnId }, data: { isListFinalized: true } });
    expect((await submit(token, body)).status).toBe(410);
    expect((await submit("nope", body)).status).toBe(410);
  });

  it("limits how many can be sent in an hour", async () => {
    const { id, token } = await newLink();
    await prisma.guestRequest.createMany({ data: Array.from({ length: 200 }, (_, i) => ({ functionId: fnId, linkId: id, name: `F${i}`, phoneRaw: "9000000001" })) });
    expect((await submit(token, { name: "Rasheed", phone: "9000000001" })).status).toBe(429);
  });

  it("is managed only by managers", async () => {
    const { id, token } = await newLink();
    await submit(token, { name: "Rasheed", phone: "9000000001" });
    const [w] = await waiting();
    signInAs(await addMember("helper@test.local"));
    expect((await call(linksRoute.POST, { method: "POST", url: q("/x"), body: { subFunctionIds: [mainId] } })).status).toBe(403);
    expect((await call(linkRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id }, body: { revoked: true } })).status).toBe(403);
    expect((await call(dismissRoute.POST, { method: "POST", url: q("/x"), body: { ids: [w.id] } })).status).toBe(403);
    expect((await commit([row("Rasheed", "9000000001", { requestIds: [w.id] })])).status).toBe(403);
    signInAs(admin);
    expect((await call(dismissRoute.POST, { method: "POST", url: q("/x"), body: { ids: [w.id] } })).json).toEqual({ dismissed: 1 });
    expect(await waiting()).toHaveLength(0);
  });
});

describe("assistant", () => {
  const ask = (body: object = {}) => call(assistantRoute.POST, { method: "POST", url: q("/x"), body: { message: "Add Rasheed", draft: [], ...body } });
  const change = { action: "add", row: 0, name: "Rasheed", phone: "9000000001", addWithoutPhone: false, headcount: 5, gents: -1, ladies: -1, kids: -1, category: "friends", location: "Atlantis", invitedTo: ["nikah", "Made up"], notes: "" };
  const answer = (changes: object[], extra: object = {}) =>
    ai.create.mockResolvedValue({
      stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 100 },
      content: [{ type: "text", text: JSON.stringify({ reply: "Added.", changes }) }], ...extra,
    });
  const turnOn = () => prisma.eventFunction.update({ where: { id: fnId }, data: { aiEnabled: true } });

  beforeEach(() => {
    ai.create.mockReset();
    vi.stubEnv("ANTHROPIC_API_KEY", "test-only");
    vi.stubEnv("AI_MODEL", "");
    vi.stubEnv("AI_MONTHLY_BUDGET_USD", "5");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is off until the Super Admin turns it on", async () => {
    expect((await ask()).json.code).toBe("AI_OFF");
    const helper = await addMember("helper@test.local", { role: "FUNCTION_MANAGER" });
    const toggle = () => call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id: fnId }, body: { aiEnabled: true } });
    signInAs(helper);
    expect((await toggle()).status).toBe(403);
    signInAs(admin);
    expect((await toggle()).status).toBe(200);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect((await ask()).json.code).toBe("AI_NOT_CONFIGURED");
    expect(ai.create).not.toHaveBeenCalled();
  });

  it("suggests changes, uses only names from this event, and saves no guests", async () => {
    await turnOn();
    await commit([row("Private Person", "9000000099")]);
    answer([change, { ...change, action: "remove", row: 7 }]);
    const r = await ask();
    expect(r.json.changes).toHaveLength(1);
    expect(r.json.changes[0]).toMatchObject({ name: "Rasheed", headcount: "5", gents: "", category: "Friends", location: "", subIds: [nikahId] });
    expect(await prisma.guest.count()).toBe(1);
    expect(JSON.stringify(ai.create.mock.calls[0])).not.toMatch(/Private Person|9000000099/);
    expect((await prisma.aiUsage.findFirstOrThrow()).costUsd).toBeCloseTo(0.006);
  });

  it("stops at the monthly limit", async () => {
    await turnOn();
    const membership = await prisma.membership.findFirstOrThrow({ where: { functionId: fnId } });
    await prisma.aiUsage.create({ data: { functionId: fnId, membershipId: membership.id, model: "x", inputTokens: 1, outputTokens: 1, costUsd: 5 } });
    expect((await ask()).json.code).toBe("AI_BUDGET");
    expect(ai.create).not.toHaveBeenCalled();
  });

  it("explains unusable answers instead of failing", async () => {
    await turnOn();
    for (const extra of [{ stop_reason: "refusal", content: [] }, { stop_reason: "max_tokens" }, { stop_reason: "schema_enforcement_failed" }, { content: [{ type: "text", text: "{oops" }] }]) {
      answer([], extra);
      expect((await ask()).status).toBe(502);
    }
    expect(await prisma.aiUsage.count()).toBe(4);
  });

  it("refuses strangers", async () => {
    await turnOn();
    signInAs(await makeUser("stranger@test.local"));
    expect((await ask()).status).toBeGreaterThanOrEqual(403);
    expect(ai.create).not.toHaveBeenCalled();
  });
});
