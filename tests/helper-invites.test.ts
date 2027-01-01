import { createHash, createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as functionsRoute from "@/app/api/functions/route";
import * as guestsRoute from "@/app/api/guests/route";
import * as helpersRoute from "@/app/api/helpers/route";
import * as helperRoute from "@/app/api/helpers/[id]/route";
import * as signInRoute from "@/app/api/helper-sign-in/[token]/route";
import * as memberRoute from "@/app/api/members/[id]/route";
import * as registerRoute from "@/app/api/register/route";
import * as whatsAppRoute from "@/app/api/whatsapp/route";
import * as webhookRoute from "@/app/api/whatsapp/webhook/[id]/route";
import { prisma } from "@/lib/db";
import { HELPER_COOKIE, HELPER_LIMITS, getHelperPage, startHelperSignIn, userFromHelperKey } from "@/lib/services/helper-invites";
import { joinWithToken } from "@/lib/services/members";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

const SECRET = "app-secret-for-tests";
const SENDER = "111222333444";
const FATIMA = "971500000001";
let fnId: string;
let admin: { id: string };
let calls: string[];
let sent: any[]; // what went out on WhatsApp
let sendFails: boolean;

const q = (id = fnId) => `/x?functionId=${id}`;
const newEvent = async () => (await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).json.id as string;
const connect = (id = fnId, appSecret = SECRET) => call(whatsAppRoute.PUT, { method: "PUT", url: q(id), body: { phoneNumberId: SENDER, wabaId: "555666777", token: "test-token-value", appSecret } });
const invite = (body: object = { name: "Fatima", phone: "+971 50 000 0001" }, id = fnId) => call(helpersRoute.POST, { method: "POST", url: q(id), body });
const list = async () => (await call(helpersRoute.GET, { url: q() })).json;
const setRemoved = (id: string, removed: boolean) => call(helperRoute.PATCH, { method: "PATCH", url: q(), params: { id }, body: { removed } });
const inviteRow = (functionId = fnId) => prisma.helperInvite.findFirstOrThrow({ where: { functionId } });

async function member(email: string, role: "FUNCTION_MANAGER" | "CONTRIBUTOR") {
  const u = await makeUser(email);
  await prisma.membership.create({ data: { functionId: fnId, userId: u.id, role, status: "APPROVED", displayName: role } });
  return u;
}

/** What Meta sends us when somebody writes to the sender. */
async function wrote(from: string, body: string, { secret = SECRET, functionId = fnId } = {}) {
  const { id } = await prisma.whatsAppConnection.findUniqueOrThrow({ where: { functionId } });
  const messages = [{ id: `wamid.${crypto.randomUUID()}`, from, type: "text", text: { body } }];
  const raw = JSON.stringify({ entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: SENDER }, messages } }] }] });
  const headers = { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}` };
  return (await webhookRoute.POST(new NextRequest("http://localhost:3000/x", { method: "POST", body: raw, headers }), { params: Promise.resolve({ id }) })).status;
}
const textOf = (url: string) => new URL(url).searchParams.get("text")!;
async function stateFor(token: string, key: string) {
  const req = new NextRequest("http://localhost:3000/x", { headers: { cookie: `${HELPER_COOKIE}=${key}` } });
  return (await (await signInRoute.GET(req, { params: Promise.resolve({ token }) })).json()).state;
}
/** The whole way in, as the helper does it. */
async function signInHelper(from = FATIMA) {
  const { token } = await inviteRow();
  const { url, key } = await startHelperSignIn(token);
  await wrote(from, textOf(url));
  return userFromHelperKey(key);
}

beforeEach(async () => {
  await resetDb();
  calls = [];
  sent = [];
  sendFails = false;
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push(url);
    if (url.endsWith("/messages")) {
      sent.push(JSON.parse(String(init?.body)));
      return sendFails ? Response.json({ error: { message: "no" } }, { status: 400 }) : Response.json({ messages: [{ id: `wamid.${sent.length}` }] });
    }
    return Response.json(url.includes("fields=display") ? { display_phone_number: "+971 50 999 9999", verified_name: "Rose Events" } : { success: true });
  });
  admin = await makeUser(ADMIN_EMAIL);
  signInAs(admin);
  fnId = await newEvent();
  expect((await connect()).status).toBe(200);
});
afterEach(() => vi.unstubAllGlobals());

describe("who can invite", () => {
  it("lets the organiser and function managers invite, and nobody else", async () => {
    expect((await invite()).status).toBe(200);
    signInAs(await member("m@test.local", "FUNCTION_MANAGER"));
    expect((await invite({ name: "Bibi", phone: "+971 50 000 0002" })).status).toBe(200);
    expect((await list()).helpers).toHaveLength(2);
    signInAs(await member("c@test.local", "CONTRIBUTOR"));
    expect((await invite({ name: "Cara", phone: "+971 50 000 0003" })).status).toBe(403);
    expect((await call(helpersRoute.GET, { url: q() })).status).toBe(403);
    expect((await setRemoved((await inviteRow()).id, true)).status).toBe(403);
    signInAs(await makeUser("stranger@test.local"));
    expect((await invite({ name: "Cara", phone: "+971 50 000 0003" })).status).toBe(404);
    signInAs(null);
    expect((await invite({ name: "Cara", phone: "+971 50 000 0003" })).status).toBe(401);
    expect(await prisma.helperInvite.count()).toBe(2);
  });

  it("checks the number, refuses doubles, and needs a sender", async () => {
    expect((await invite({ name: "Fatima", phone: "12345" })).status).toBe(422);
    expect((await invite()).status).toBe(200);
    expect((await invite({ name: "Again", phone: "00971 0500000001" })).status).toBe(409);
    await prisma.whatsAppConnection.deleteMany();
    expect((await invite({ name: "Bibi", phone: "+971 50 000 0002" })).status).toBe(422);
    expect((await list()).ready).toBe(false);
  });

  it("sends nothing until the helper writes", async () => {
    calls = [];
    await invite();
    await startHelperSignIn((await inviteRow()).token);
    await list();
    expect(calls).toEqual([]);
    const [h] = (await list()).helpers;
    expect(h.shareUrl).toContain(`https://wa.me/${FATIMA}?text=`);
    expect(textOf(h.shareUrl)).toContain(h.url);
  });
});

describe("signing in", () => {
  beforeEach(async () => { expect((await invite()).status).toBe(200); });

  it("opens only this event, as a contributor, and gives the same account next time", async () => {
    const { token } = await inviteRow();
    const { url, key } = await startHelperSignIn(token);
    expect(url).toMatch(/^https:\/\/wa\.me\/971509999999\?text=/);
    expect(await stateFor(token, key)).toBe("WAITING");
    expect(await userFromHelperKey(key)).toBeNull();
    await wrote(FATIMA, textOf(url));
    expect(await stateFor(token, key)).toBe("VERIFIED");
    expect(await stateFor(token, "someone-else")).toBe("EXPIRED");

    const user = (await userFromHelperKey(key))!;
    expect(user).toMatchObject({ name: "Fatima", email: null, isSuperAdmin: false });
    expect(await userFromHelperKey(key)).toBeNull(); // works once
    const [m] = await prisma.membership.findMany({ where: { userId: user.id } });
    expect(m).toMatchObject({ functionId: fnId, role: "CONTRIBUTOR", status: "APPROVED", displayName: "Fatima", canBrowseAllGuests: false });
    expect((await signInHelper())?.id).toBe(user.id);
    expect(await prisma.membership.count({ where: { userId: user.id } })).toBe(1);

    signInAs(user);
    const main = await prisma.subFunction.findFirstOrThrow({ where: { functionId: fnId, isMain: true } });
    expect((await call(guestsRoute.POST, { method: "POST", url: q(), body: { name: "Sara", phone: "9000000001", subFunctionIds: [main.id] } })).status).toBeLessThan(300);
    signInAs(admin);
    expect((await list()).helpers[0]).toMatchObject({ state: "JOINED", guestsAdded: 1 });
    expect(await prisma.guestMessage.count()).toBe(0); // the code is not a guest's message
  });

  it("refuses another number, a wrong signature, a wrong code and an old code", async () => {
    const { token } = await inviteRow();
    const { url, key } = await startHelperSignIn(token);
    expect(await wrote(FATIMA, textOf(url), { secret: "wrong" })).toBe(403);
    await wrote(FATIMA, "My code: EP-AAAAAAAA");
    expect(await stateFor(token, key)).toBe("WAITING");
    await wrote("971500000099", textOf(url));
    expect(await stateFor(token, key)).toBe("WRONG_NUMBER");
    expect(await userFromHelperKey(key)).toBeNull();
    await wrote(FATIMA, textOf(url)); // then from the right phone
    expect(await stateFor(token, key)).toBe("VERIFIED");

    await prisma.helperSignIn.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await userFromHelperKey(key)).toBeNull();
    const late = await startHelperSignIn(token);
    await prisma.helperSignIn.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await wrote(FATIMA, textOf(late.url));
    expect(await stateFor(token, late.key)).toBe("EXPIRED");
    for (const bad of ["", null, undefined, 5, "guess"]) expect(await userFromHelperKey(bad)).toBeNull();
    expect(await prisma.user.count()).toBe(1);
  });

  it("answers once with a button to the guest list, and goes on when that fails", async () => {
    const { token } = await inviteRow();
    const first = await startHelperSignIn(token);
    await wrote(FATIMA, textOf(first.url));
    await wrote(FATIMA, textOf(first.url));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: FATIMA, type: "interactive", interactive: { type: "cta_url", action: { parameters: { display_text: "Open guest list" } } } });
    expect(sent[0].interactive.action.parameters.url).toMatch(new RegExp(`/helper/${token}\\?key=[\\w-]{43}$`));
    expect(sent[0].interactive.body.text).toContain("Fatima");

    // Another phone is told which number to use, without a link.
    const second = await startHelperSignIn(token);
    await wrote("971500000099", textOf(second.url));
    await wrote("971500000099", textOf(second.url));
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ to: "971500000099", type: "text" });
    expect(sent[1].text.body).toContain("0001");
    expect(sent[1].text.body).not.toContain(token);
    await wrote(FATIMA, "Hello, is anybody there?");
    await wrote(FATIMA, "My code: EP-AAAAAAAA");
    expect(sent).toHaveLength(2);

    sendFails = true;
    expect(await wrote(FATIMA, textOf(second.url))).toBe(200);
    expect(sent).toHaveLength(3);
    expect(await userFromHelperKey(second.key)).not.toBeNull();
  });

  it("signs in from the button alone, in a browser that knows nothing", async () => {
    const { token } = await inviteRow();
    const tried = await startHelperSignIn(token);
    await wrote(FATIMA, textOf(tried.url));
    const linkKey = new URL(sent[0].interactive.action.parameters.url).searchParams.get("key")!;
    expect(linkKey).not.toBe(tried.key);
    expect(await getHelperPage(token, undefined, linkKey)).toMatchObject({ linkWorks: true, started: null });
    expect(await getHelperPage(token, undefined, "guess")).toMatchObject({ linkWorks: false });

    const user = (await userFromHelperKey(linkKey))!;
    expect(user.name).toBe("Fatima");
    expect(await userFromHelperKey(linkKey)).toBeNull(); // works once
    expect(await getHelperPage(token, undefined, linkKey)).toMatchObject({ linkWorks: false });
    // The page they came from still opens too, for the same person.
    expect((await userFromHelperKey(tried.key))?.id).toBe(user.id);

    // It is not a code to send, does not use up their tries, and ends after a day or when they are removed.
    await startHelperSignIn(token);
    const { code } = await prisma.helperSignIn.findFirstOrThrow({ where: { code: { startsWith: "LINK-" } } });
    await wrote(FATIMA, `My code: EP-${code.slice(5)}`);
    expect(sent).toHaveLength(1);
    const keys: string[] = [];
    for (let i = 0; i < 2; i++) {
      await wrote(FATIMA, textOf((await startHelperSignIn(token)).url));
      keys.push(new URL(sent.at(-1).interactive.action.parameters.url).searchParams.get("key")!);
    }
    await prisma.helperSignIn.updateMany({ where: { keyHash: createHash("sha256").update(keys[0]).digest("hex") }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await userFromHelperKey(keys[0])).toBeNull();
    await setRemoved((await inviteRow()).id, true);
    expect(await getHelperPage(token, undefined, keys[1])).toBeNull();
    expect(await userFromHelperKey(keys[1])).toBeNull();
  });

  it("does not let another organiser's sender confirm a helper of this event", async () => {
    const mine = fnId;
    const { url, key } = await startHelperSignIn((await inviteRow()).token);
    const other = await newEvent();
    await connect(other, "other-secret"); // claims the same number with its own app
    expect(await wrote(FATIMA, textOf(url), { secret: "other-secret", functionId: other })).toBe(200);
    expect(await userFromHelperKey(key)).toBeNull();
    // The same person in two events gets two separate accounts.
    await wrote(FATIMA, textOf(url));
    const a = (await userFromHelperKey(key))!;
    await invite(undefined, other);
    fnId = other;
    const second = await startHelperSignIn((await inviteRow(other)).token);
    await wrote(FATIMA, textOf(second.url), { secret: "other-secret" });
    const b = (await userFromHelperKey(second.key))!;
    expect(b.id).not.toBe(a.id);
    expect(await prisma.membership.count({ where: { userId: b.id, functionId: mine } })).toBe(0);
  });

  it("makes one account when two phones finish together, and limits tries", async () => {
    const { token } = await inviteRow();
    const tries = [await startHelperSignIn(token), await startHelperSignIn(token)];
    for (const t of tries) await wrote(FATIMA, textOf(t.url));
    const [x, y] = await Promise.all(tries.map((t) => userFromHelperKey(t.key)));
    expect(x!.id).toBe(y!.id);
    for (let i = tries.length; i < HELPER_LIMITS.triesAnHour; i++) await startHelperSignIn(token);
    await expect(startHelperSignIn(token)).rejects.toMatchObject({ status: 429 });
    await expect(startHelperSignIn("unknown")).rejects.toMatchObject({ status: 404 });
  });

  it("does not open registration, new events or other invite links", async () => {
    const user = (await signInHelper())!;
    await prisma.siteSetting.upsert({ where: { id: "site" }, update: { openSignup: true }, create: { openSignup: true } });
    await prisma.inviteLink.create({ data: { functionId: fnId, token: "link", role: "FUNCTION_MANAGER", requiresApproval: false, createdById: admin.id } });
    signInAs(user);
    const details = { name: "Fatima", phone: "+971500000001", city: "Dubai", eventType: "WEDDING", requestedPlan: "PRO", acceptTerms: true };
    expect((await call(registerRoute.POST, { method: "POST", url: "/x", body: details })).status).toBe(403);
    expect((await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).status).toBe(403);
    await expect(joinWithToken({ ...user, isSuperAdmin: false }, "link")).rejects.toMatchObject({ status: 403 });
    expect(await prisma.customer.count()).toBe(0);
  });

  it("waits for approval when the plan has no room left", async () => {
    const { url, key } = await startHelperSignIn((await inviteRow()).token);
    await prisma.functionEntitlement.update({ where: { functionId: fnId }, data: { maxApprovedMembers: 1 } });
    await wrote(FATIMA, textOf(url));
    const user = (await userFromHelperKey(key))!;
    expect(await prisma.membership.findFirstOrThrow({ where: { userId: user.id } })).toMatchObject({ status: "PENDING", approvedAt: null });
    expect((await invite({ name: "Bibi", phone: "+971 50 000 0002" })).status).toBe(403);
  });
});

describe("removing", () => {
  beforeEach(async () => { await invite(); });

  it("stops the link and the access at once, and only the organiser lets them back in", async () => {
    const { id, token } = await inviteRow();
    const { url, key } = await startHelperSignIn(token);
    await wrote(FATIMA, textOf(url));
    const user = (await signInHelper())!;
    const manager = await member("m@test.local", "FUNCTION_MANAGER");
    signInAs(manager);
    expect((await setRemoved(id, true)).status).toBe(200);
    expect(await userFromHelperKey(key)).toBeNull(); // a confirmed try from before
    expect(await getHelperPage(token, key)).toBeNull();
    signInAs(user);
    expect((await call(guestsRoute.GET, { url: q() })).status).toBe(403);
    signInAs(manager);
    expect((await setRemoved(id, false)).status).toBe(403);
    signInAs(admin);
    expect((await setRemoved(id, false)).status).toBe(200);
    expect((await signInHelper())?.id).toBe(user.id);
  });

  it("follows Block and Approve in Members, and protects function managers", async () => {
    const user = (await signInHelper())!;
    const { id, token } = await inviteRow();
    const m = await prisma.membership.findFirstOrThrow({ where: { userId: user.id } });
    const patch = (body: object) => call(memberRoute.PATCH, { method: "PATCH", url: q(), params: { id: m.id }, body });
    await patch({ status: "BLOCKED" });
    expect((await list()).helpers[0].state).toBe("REMOVED");
    await expect(startHelperSignIn(token)).rejects.toMatchObject({ status: 404 });
    await setRemoved(id, true);
    await patch({ status: "APPROVED", role: "FUNCTION_MANAGER" });
    expect((await inviteRow()).revokedAt).toBeNull();
    signInAs(await member("m@test.local", "FUNCTION_MANAGER"));
    expect((await setRemoved(id, true)).status).toBe(403);
  });
});
