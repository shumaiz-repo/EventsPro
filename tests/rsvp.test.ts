import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/access";
import * as functionsRoute from "@/app/api/functions/route";
import * as functionRoute from "@/app/api/functions/[id]/route";
import * as guestsRoute from "@/app/api/guests/route";
import * as guestRoute from "@/app/api/guests/[id]/route";
import * as bulkRoute from "@/app/api/guests/bulk/commit/route";
import * as recordRoute from "@/app/api/guests/[id]/rsvp/route";
import * as rsvpRoute from "@/app/api/rsvp/[token]/route";
import * as messageRoute from "@/app/api/rsvp/[token]/message/route";
import * as calendarRoute from "@/app/api/rsvp/[token]/calendar/route";
import * as queueRoute from "@/app/api/invitations/queue/route";
import * as sharedRoute from "@/app/api/invitations/shared/route";
import * as sendRoute from "@/app/api/invitations/send/route";
import * as replyRoute from "@/app/api/messages/reply/route";
import * as arrangementRoute from "@/app/api/arrangements/[id]/route";
import * as checkInRoute from "@/app/api/check-in/route";
import * as undoRoute from "@/app/api/check-in/[id]/route";
import * as markRoute from "@/app/api/invitations/mark/route";
import * as whatsAppRoute from "@/app/api/whatsapp/route";
import * as webhookRoute from "@/app/api/whatsapp/webhook/[id]/route";
import * as siteRoute from "@/app/api/site/route";
import * as planRoute from "@/app/api/site/plans/[key]/route";
import * as eventPlanRoute from "@/app/api/site/events/[id]/route";
import * as planRequestRoute from "@/app/api/plan-request/route";
import { listArrangements } from "@/lib/services/care";
import { doorView, passEvent } from "@/lib/services/checkin";
import { listInvitations, listMessages } from "@/lib/services/invitations";
import { getInvitation, replyState, rsvpSummary, todayIn } from "@/lib/services/rsvp";
import { filtersFrom, listGuests } from "@/lib/services/guests";
import { getWhatsAppSettings } from "@/lib/services/whatsapp";
import { getEntitlement } from "@/lib/entitlements";
import { NextRequest } from "next/server";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

type User = Awaited<ReturnType<typeof makeUser>>;
let admin: User;
let fnId: string;
let mainId: string;
let nikahId: string;

const q = (id = fnId) => `/x?functionId=${id}`;
const post = (h: unknown, body: object, params?: Record<string, string>, method = "POST") => call(h, { method, url: q(), body, params });
const settings = (body: object) => call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id: fnId }, body });
const plan = (planKey: string, planUntil = "") => call(eventPlanRoute.PATCH, { method: "PATCH", url: "/x", params: { id: fnId }, body: { planKey, planUntil } });

async function addMember(email: string, extra: object = {}) {
  const user = await makeUser(email);
  const m = await prisma.membership.create({ data: { functionId: fnId, userId: user.id, role: "CONTRIBUTOR", status: "APPROVED", displayName: user.name!, ...extra } });
  return { user, id: m.id };
}
async function addGuest(name: string, phone: string, extra: object = {}) {
  const r = await post(guestsRoute.POST, { name, phone, subFunctionIds: [mainId, nikahId], expectedHeadcount: 4, ...extra });
  expect(r.status).toBe(200);
  return r.json.guest.id as string;
}
/** The guest's secret link, made the way the Invitations page makes it. */
async function tokenOf(id: string) {
  await listInvitations(await requireAccess(fnId), { show: "ALL", page: 1 });
  return (await prisma.guest.findUniqueOrThrow({ where: { id } })).rsvpToken!;
}
const reply = (token: string, body: object) => call(rsvpRoute.POST, { method: "POST", url: "/x", params: { token }, body });
const all = (a: string) => ({ [mainId]: a, [nikahId]: a });

beforeEach(async () => {
  await resetDb();
  admin = await makeUser(ADMIN_EMAIL, "Super Admin");
  signInAs(admin);
  fnId = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: { ...WEDDING, eventDate: "2090-01-17" } })).json.id;
  const subs = await prisma.subFunction.findMany({ where: { functionId: fnId } });
  mainId = subs.find((s) => s.isMain)!.id;
  nikahId = subs.find((s) => s.name === "Nikah")!.id;
  expect((await settings({ rsvpEnabled: true, isListFinalized: true })).status).toBe(200);
});
afterEach(() => vi.unstubAllGlobals());

describe("guest replies", () => {
  it("saves an answer for each part, the number of people and a greeting", async () => {
    const token = await tokenOf(await addGuest("Sara", "9000000001"));
    signInAs(null);
    expect((await reply(token, { answers: { [mainId]: "YES" } })).status).toBe(422); // every part needs an answer
    const r = await reply(token, { answers: { [mainId]: "YES", [nikahId]: "NO" }, gentsCount: 1, ladiesCount: 2, kidsCount: "", message: "Congratulations" });
    expect(r.json.status).toBe("YES");
    const inv = (await getInvitation(token))!;
    expect(inv.guest).toMatchObject({ status: "YES", headcount: 3, ladies: 2 });
    signInAs(admin);
    const access = await requireAccess(fnId);
    expect((await listMessages(access))[0]).toMatchObject({ body: "Congratulations", unread: true });
    const s = await rsvpSummary(access);
    expect(s.total).toMatchObject({ YES: 1, people: 3 });
    expect(s.parts.find((p) => p.id === nikahId)).toMatchObject({ NO: 1, people: 0 });
  });

  it("clears the numbers when the guest says no, and still takes greetings", async () => {
    const token = await tokenOf(await addGuest("Sara", "9000000001"));
    await reply(token, { answers: all("YES"), headcount: 4 });
    await reply(token, { answers: all("NO"), headcount: 4 });
    expect((await getInvitation(token))!.guest).toMatchObject({ status: "NO", headcount: null });
    expect((await call(messageRoute.POST, { method: "POST", url: "/x", params: { token }, body: { message: "Best wishes" } })).status).toBe(200);
    await settings({ guestMessages: false });
    expect((await call(messageRoute.POST, { method: "POST", url: "/x", params: { token }, body: { message: "Again" } })).status).toBe(403);
  });

  it("limits messages per guest", async () => {
    const token = await tokenOf(await addGuest("Sara", "9000000001"));
    const send = () => call(messageRoute.POST, { method: "POST", url: "/x", params: { token }, body: { message: "Hi" } });
    for (let i = 0; i < 20; i++) expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(429);
  });

  it("keeps to the invited number only when the organiser wants that", async () => {
    const token = await tokenOf(await addGuest("Sara", "9000000001"));
    expect((await reply(token, { answers: all("YES"), headcount: 6 })).status).toBe(200);
    await settings({ rsvpLimitToInvited: true });
    expect((await reply(token, { answers: all("YES"), headcount: 6 })).status).toBe(422);
    expect((await reply(token, { answers: all("YES"), headcount: 4 })).status).toBe(200);
  });

  it("closes after the deadline, on cancelling and when turned off, in the event's time zone", async () => {
    const token = await tokenOf(await addGuest("Sara", "9000000001"));
    const yes = () => reply(token, { answers: all("YES") });
    await settings({ rsvpDeadline: "2020-01-01" });
    expect((await yes()).status).toBe(410);
    await settings({ rsvpDeadline: "", eventStatus: "CANCELLED", statusNote: "Sorry" });
    expect((await yes()).status).toBe(410);
    expect((await getInvitation(token))!.event).toMatchObject({ status: "CANCELLED", statusNote: "Sorry" });
    await settings({ eventStatus: "ACTIVE", rsvpEnabled: false });
    expect((await yes()).status).toBe(410);
    await settings({ rsvpEnabled: true });
    expect((await yes()).status).toBe(200);

    expect(todayIn("Asia/Dubai", new Date("2027-01-10T21:00:00Z"))).toBe("2027-01-11");
    const fn = { ...(await prisma.eventFunction.findUniqueOrThrow({ where: { id: fnId } })), rsvpDeadline: new Date("2027-01-10"), timeZone: "America/New_York" };
    const ent = await getEntitlement(prisma, fnId);
    expect(replyState(fn, ent, null, new Date("2027-01-11T03:00:00Z"))).toBe("OPEN");
    expect(replyState({ ...fn, timeZone: "Asia/Dubai" }, ent, null, new Date("2027-01-11T03:00:00Z"))).toBe("CLOSED");
  });

  it("shows a guest nothing the team keeps private, and stops old or wrong links", async () => {
    const id = await addGuest("Sara", "9000000001", { notes: "secret note", isSpecial: true, preferences: { hotel: "yes", "hotel.note": "secret budget" } });
    const token = await tokenOf(id);
    const text = JSON.stringify(await getInvitation(token));
    expect(text).not.toMatch(/secret|isSpecial|9000000001/);
    expect(await getInvitation("nope")).toBeNull();
    expect((await reply("nope", { answers: {} })).status).toBe(404);
    // A corrected number means the old link may be with a stranger.
    await call(guestRoute.PATCH, { method: "PATCH", url: q(), params: { id }, body: { phone: "9000000002" } });
    expect(await getInvitation(token)).toBeNull();
    const second = await tokenOf(id);
    await call(guestRoute.PATCH, { method: "PATCH", url: q(), params: { id }, body: { planStatus: "EXCLUDED" } });
    expect(await getInvitation(second)).toBeNull();
  });

  it("rejects answers for parts the guest is not invited to", async () => {
    const token = await tokenOf(await addGuest("Sara", "9000000001", { subFunctionIds: [mainId] }));
    expect((await reply(token, { answers: all("YES") })).status).toBe(422);
  });

  it("keeps an answer when the organiser edits the guest or adds a part", async () => {
    const id = await addGuest("Sara", "9000000001", { subFunctionIds: [mainId] });
    await reply(await tokenOf(id), { answers: { [mainId]: "YES" }, headcount: 2 });
    await call(guestRoute.PATCH, { method: "PATCH", url: q(), params: { id }, body: { subFunctionIds: [mainId, nikahId] } });
    const g = await prisma.guest.findUniqueOrThrow({ where: { id }, include: { subFunctions: true } });
    expect(g.rsvpStatus).toBe("YES");
    expect(g.subFunctions.find((s) => s.subFunctionId === mainId)!.rsvp).toBe("YES");
    expect(g.subFunctions.find((s) => s.subFunctionId === nikahId)!.rsvp).toBe("PENDING");
  });

  it("lets the team record an answer, but only for guests they may see", async () => {
    const id = await addGuest("Sara", "9000000001");
    const helper = await addMember("helper@test.local");
    signInAs(helper.user);
    expect((await post(recordRoute.POST, { answers: all("YES") }, { id })).status).toBe(404);
    signInAs(admin);
    expect((await post(recordRoute.POST, { answers: { [mainId]: "YES" }, headcount: 3 }, { id })).json.status).toBe("YES");
    expect((await prisma.guest.findUniqueOrThrow({ where: { id } })).rsvpVia).toBe("ORGANISER");
  });

  it("does not give a part without a date the main event's date and hall", async () => {
    const token = await tokenOf(await addGuest("Sara", "9000000001"));
    const parts = (await getInvitation(token))!.parts;
    expect(parts.find((p) => p.id === mainId)).toMatchObject({ date: "2090-01-17", venue: "Crescent Auditorium, Kozhikode" });
    expect(parts.find((p) => p.id === nikahId)).toMatchObject({ date: null, venue: "" });
    expect((await call(calendarRoute.GET, { url: "/x", params: { token } })).json.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it("makes a calendar file without the parts the guest declined", async () => {
    const token = await tokenOf(await addGuest("Sara", "9000000001"));
    await prisma.subFunction.update({ where: { id: nikahId }, data: { date: new Date("2090-01-16") } });
    await reply(token, { answers: { [mainId]: "YES", [nikahId]: "NO" } });
    const r = await call(calendarRoute.GET, { url: "/x", params: { token } });
    expect(r.headers.get("content-type")).toContain("text/calendar");
    expect(r.json.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(r.json).toContain("DTSTART;VALUE=DATE:20900117");
  });
});

describe("preferences and special guests", () => {
  it("asks only the chosen questions and ignores the rest", async () => {
    await settings({ askAll: ["diet", "allergies"], askSpecial: ["hotel"], customQuestions: [{ id: "shirt", label: "T-shirt size" }] });
    const normal = await tokenOf(await addGuest("Sara", "9000000001"));
    const vip = await tokenOf(await addGuest("Omar", "9000000002", { isSpecial: true }));
    expect((await getInvitation(normal))!.questions).toEqual(["diet", "allergies"]);
    expect((await getInvitation(vip))!.questions).toEqual(["diet", "allergies", "hotel"]);
    await reply(normal, { answers: all("YES"), headcount: 3, preferences: { diet: { Vegetarian: 2, Halal: 1, Bogus: 9 }, hotel: "yes", "custom:shirt": "L", evil: "x" } });
    const g = await prisma.guest.findFirstOrThrow({ where: { name: "Sara" } });
    expect(g.preferences).toEqual({ diet: { Vegetarian: 2, Halal: 1 }, "custom:shirt": "L" });
    expect(await prisma.arrangement.count()).toBe(0);
    expect((await rsvpSummary(await requireAccess(fnId))).food).toEqual([["Vegetarian", 2], ["Halal", 1]]);
  });

  it("turns a travel request into a task that any member can handle", async () => {
    await settings({ askSpecial: ["hotel", "airportPickup"] });
    const id = await addGuest("Omar", "9000000002", { isSpecial: true });
    const token = await tokenOf(id);
    const ask = (from: string, hotel = "yes") => reply(token, { answers: all("YES"), preferences: { hotel, "hotel.from": from } });
    await ask("2090-01-15");
    const task = await prisma.arrangement.findFirstOrThrow({ where: { type: "hotel" } });

    const helper = await addMember("helper@test.local");
    const other = await addMember("other@test.local");
    const patch = (body: object) => post(arrangementRoute.PATCH, body, { id: task.id }, "PATCH");
    signInAs(helper.user);
    expect((await patch({ status: "ARRANGED" })).status).toBe(404); // not theirs yet
    signInAs(admin);
    expect((await patch({ assigneeId: helper.id })).status).toBe(200);
    signInAs(helper.user);
    expect(await listArrangements(await requireAccess(fnId))).toHaveLength(1);
    expect((await patch({ status: "ARRANGED", guestNote: "Rose Hotel, booking 123", note: "Paid by host" })).status).toBe(200);
    expect((await patch({ assigneeId: other.id })).status).toBe(403);
    signInAs(other.user);
    expect(await listArrangements(await requireAccess(fnId))).toHaveLength(0);

    signInAs(null);
    const inv = JSON.stringify(await getInvitation(token));
    expect(inv).toContain("Rose Hotel, booking 123");
    expect(inv).not.toContain("Paid by host");

    await ask("2090-01-16"); // new dates after the booking
    expect(await prisma.arrangement.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: "IN_PROGRESS", changed: true });
    await reply(token, { answers: all("NO") });
    expect(await prisma.arrangement.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: "CANCELLED", changed: true });
    await ask("2090-01-16");
    expect(await prisma.arrangement.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: "NEW" });
  });
});

describe("invitations", () => {
  it("opens after the list is final, and helpers invite only their own guests", async () => {
    const mine = await addGuest("Sara", "+971 50 000 0001");
    await tokenOf(mine);
    const helper = await addMember("helper@test.local");
    signInAs(helper.user);
    const access = await requireAccess(fnId);
    expect((await listInvitations(access, { show: "ALL", page: 1 })).guests).toHaveLength(0);
    expect((await post(sharedRoute.POST, { guestId: mine, kind: "INVITE" })).status).toBe(404);
    signInAs(admin);
    const [row] = (await listInvitations(await requireAccess(fnId), { show: "ALL", page: 1 })).guests;
    const queue = async () => (await post(queueRoute.POST, { via: "WHATSAPP" })).json.guests;
    expect((await queue())[0]).toMatchObject({ number: "+971500000001" });
    expect((await queue())[0].text).not.toContain("http"); // no link unless the organiser wants it
    await settings({ inviteGuestLink: true });
    expect((await queue())[0].text).toContain(row.link);
    expect((await post(sharedRoute.POST, { guestId: mine, kind: "INVITE" })).status).toBe(200);
    expect((await listInvitations(await requireAccess(fnId), { show: "NO_REPLY", page: 1 })).guests[0].kind).toBe("REMINDER");
    await settings({ isListFinalized: false });
    await expect(listInvitations(await requireAccess(fnId), { show: "ALL", page: 1 })).rejects.toMatchObject({ code: "LIST_NOT_FINAL" });
  });
});

describe("invited by phone", () => {
  const guest = (id: string) => prisma.guest.findUniqueOrThrow({ where: { id } });
  const mark = (guestIds: string[], invited = true) => post(markRoute.POST, { guestIds, invited });
  const patch = (id: string, body: object) => call(guestRoute.PATCH, { method: "PATCH", url: q(), params: { id }, body });

  it("is marked and undone by hand, before the list is final too", async () => {
    await settings({ isListFinalized: false });
    const a = await addGuest("Sara", "");
    const b = await addGuest("Omar", "9000000002");
    const out = await addGuest("Left out", "9000000003");
    await patch(out, { planStatus: "EXCLUDED" });
    expect((await mark([a, b, out])).json).toEqual({ updated: 2 });
    expect((await guest(a)).inviteStatus).toBe("MANUAL");
    expect((await guest(a)).invitedAt).not.toBeNull();
    expect((await mark([a])).json).toEqual({ updated: 0 });
    // A first number, or a corrected one, does not undo the phone call.
    expect((await patch(a, { phone: "+971 50 000 0001" })).status).toBe(200);
    expect((await patch(a, { phone: "+971 50 000 0009" })).status).toBe(200);
    expect((await guest(a)).inviteStatus).toBe("MANUAL");
    expect((await mark([a], false)).json).toEqual({ updated: 1 });
    expect(await guest(a)).toMatchObject({ inviteStatus: "NOT_STARTED", invitedAt: null });
    // What the connected sender delivered is not undone by hand.
    await prisma.guest.update({ where: { id: b }, data: { inviteStatus: "DELIVERED" } });
    expect((await mark([b], false)).json).toEqual({ updated: 0 });

    const list = async (show: string) => (await listGuests(await requireAccess(fnId), filtersFrom({ show }))).map((g) => g.name);
    expect(await list("INVITED")).toEqual(["Omar"]);
    expect(await list("NOT_INVITED")).toEqual(["Left out", "Sara"]);
    expect(await list("NO_NUMBER")).toEqual([]);
  });

  it("is only for guests this helper can see", async () => {
    const a = await addGuest("Sara", "9000000001");
    signInAs((await addMember("helper@test.local")).user);
    expect((await mark([a])).json).toEqual({ updated: 0 });
    signInAs(await makeUser("stranger@test.local"));
    expect((await mark([a])).status).toBeGreaterThanOrEqual(403);
    expect((await guest(a)).inviteStatus).toBe("NOT_STARTED");
  });

  it("can still be sent the invitation, to the WhatsApp number", async () => {
    const a = await addGuest("Sara", "9000000001", { whatsapp: "+971 50 000 0001" });
    await mark([a]);
    const rows = async () => (await listInvitations(await requireAccess(fnId), { show: "ALL", page: 1 })).guests;
    const [row] = await rows();
    expect(row).toMatchObject({ kind: "INVITE", inviteStatus: "MANUAL" });
    const number = async () => (await post(queueRoute.POST, { guestId: a, via: "WHATSAPP" })).json.guests[0].number;
    expect(await number()).toBe("+971500000001");
    // A new calling number leaves the link alone. A new WhatsApp number replaces it.
    await patch(a, { phone: "9000000005" });
    expect((await rows())[0].link).toBe(row.link);
    await patch(a, { whatsapp: "" });
    const [now] = await rows();
    expect(now.link).not.toBe(row.link);
    expect(await number()).toBe("+919000000005");
  });
});

describe("connected WhatsApp sender", () => {
  const SECRET = "app-secret-for-tests";
  const NUMBER = "111222333444";
  let sent: { url: string; body: any }[];
  let failNext: object | null;

  function stubMeta() {
    sent = [];
    failNext = null;
    let n = 0;
    vi.stubGlobal("fetch", async (url: string, init: { body?: string; headers: Record<string, string> }) => {
      expect(url).toMatch(/^https:\/\/graph\.facebook\.com\//);
      const body = init.body ? JSON.parse(init.body) : null;
      sent.push({ url, body });
      if (failNext) {
        const e = failNext;
        failNext = null;
        return Response.json({ error: e }, { status: 400 });
      }
      if (url.includes("/messages")) return Response.json({ messages: [{ id: `wamid.${++n}` }] });
      if (url.includes("fields=display")) return Response.json({ display_phone_number: "+971 50 999 9999", verified_name: "Rose Events" });
      return Response.json({ success: true });
    });
  }
  const connect = (extra: object = {}) => call(whatsAppRoute.PUT, { method: "PUT", url: q(), body: { phoneNumberId: NUMBER, wabaId: "555666777", token: "test-token-value", appSecret: SECRET, ...extra } });
  const send = (guestIds: string[], extra: object = {}) => post(sendRoute.POST, { guestIds, kind: "INVITE", agreed: true, ...extra });
  async function hook(value: object, secret = SECRET, numberId = NUMBER) {
    const id = (await prisma.whatsAppConnection.findUniqueOrThrow({ where: { functionId: fnId } })).id;
    const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: numberId }, ...value } }] }] });
    const req = new NextRequest("http://localhost:3000/x", { method: "POST", body: raw, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}` } });
    return (await webhookRoute.POST(req, { params: Promise.resolve({ id }) })).status;
  }
  const button = (id: string, contextId: string, text: string) => hook({ messages: [{ id, from: "971500000001", type: "button", context: { id: contextId }, button: { text, payload: text } }] });

  beforeEach(() => stubMeta());

  it("checks with Meta, keeps the secrets encrypted and never shows them", async () => {
    failNext = { code: 190, message: "bad token" };
    expect((await connect()).json.message).toContain("access token");
    expect(await prisma.whatsAppConnection.count()).toBe(0);
    expect((await connect()).status).toBe(200);
    const row = await prisma.whatsAppConnection.findFirstOrThrow();
    expect(JSON.stringify(row)).not.toMatch(/test-token-value|app-secret-for-tests/);
    expect(JSON.stringify(await getWhatsAppSettings(await requireAccess(fnId)))).not.toMatch(/token-value|app-secret|Box/);
    expect((await connect({ token: "", appSecret: "" })).status).toBe(200); // keeps the saved ones
    const manager = await addMember("m@test.local", { role: "FUNCTION_MANAGER" });
    signInAs(manager.user);
    expect((await connect()).status).toBe(403);
  });

  it("sends once per guest, needs consent, and reports failures", async () => {
    await connect();
    const a = await addGuest("Sara", "+971 50 000 0001");
    const b = await addGuest("Omar", "+971 50 000 0002");
    expect((await send([a], { agreed: false })).status).toBe(422);
    const [one, two] = await Promise.all([send([a]), send([a])]); // a double tap
    expect([one, two].map((r) => r.json.results[0].result).sort()).toEqual(["SENT", "SKIPPED"]);
    const m = sent.find((s) => s.url.endsWith(`${NUMBER}/messages`))!.body;
    expect(m).toMatchObject({ to: "+971500000001", type: "template", template: { name: "eventspro_invite_v1" } });
    expect(m.template.components[1]).toMatchObject({ sub_type: "url", index: "3" });
    failNext = { code: 131026, message: "undeliverable", error_data: { details: "Not a WhatsApp number" } };
    expect((await send([b])).json.results[0]).toMatchObject({ result: "FAILED", reason: "WhatsApp said: Not a WhatsApp number" });
    expect((await prisma.guest.findUniqueOrThrow({ where: { id: b } })).inviteStatus).toBe("FAILED");
    expect((await send([b])).json.results[0].result).toBe("SENT"); // a failed one can be retried
  });

  it("uses the WhatsApp number to send, and to recognise who wrote", async () => {
    await connect();
    const a = await addGuest("Sara", "9000000001", { whatsapp: "+971 50 000 0001" });
    await send([a]);
    expect(sent.find((s) => s.url.endsWith("/messages"))!.body.to).toBe("+971500000001");
    const text = (id: string, from: string, body: string) => hook({ messages: [{ id, from, type: "text", text: { body } }] });
    await text("in.1", "919000000001", "STOP"); // the calling number is not on WhatsApp for this guest
    expect((await prisma.guest.findUniqueOrThrow({ where: { id: a } })).waOptOut).toBe(false);
    await text("in.2", "971500000001", "STOP");
    expect((await prisma.guest.findUniqueOrThrow({ where: { id: a } })).waOptOut).toBe(true);
    const none = await addGuest("Omar", "");
    expect((await send([none])).json.results[0]).toMatchObject({ result: "SKIPPED", reason: "No phone number" });
  });

  it("records taps, texts and delivery from signed webhooks only", async () => {
    await connect();
    const a = await addGuest("Sara", "+971 50 000 0001");
    await send([a]);
    const out = (await prisma.guestMessage.findFirstOrThrow({ where: { guestId: a } })).waMessageId!;
    expect(await hook({ statuses: [{ id: out, status: "read" }] }, "wrong secret")).toBe(403);
    await hook({ statuses: [{ id: out, status: "read" }] });
    await hook({ statuses: [{ id: out, status: "delivered" }] }); // late, so ignored
    const guest = () => prisma.guest.findUniqueOrThrow({ where: { id: a }, include: { subFunctions: true } });
    expect((await guest()).inviteStatus).toBe("READ");

    expect(await button("in.1", out, "Sorry, I can't come")).toBe(200);
    expect(await button("in.1", out, "Sorry, I can't come")).toBe(200); // Meta repeats itself
    expect(await prisma.guestMessage.count({ where: { direction: "IN" } })).toBe(1);
    expect((await guest()).rsvpStatus).toBe("NO");
    await button("in.2", out, "Yes, I will come");
    expect((await guest()).subFunctions.every((s) => s.rsvp === "YES")).toBe(true);

    const text = (id: string, body: string, from = "971500000001") => hook({ messages: [{ id, from, type: "text", text: { body } }] });
    await text("in.3", "No"); // could answer something else, so it does not undo a yes
    expect((await guest()).rsvpStatus).toBe("YES");
    await text("in.4", "Hello", "971509999999"); // a stranger
    expect(await prisma.guestMessage.count({ where: { direction: "IN" } })).toBe(3);
    expect((await post(replyRoute.POST, { guestId: a, text: "Thank you" })).status).toBe(200);

    await text("in.5", "STOP");
    expect((await send([a], { again: true })).json.results[0]).toMatchObject({ result: "SKIPPED", reason: "Asked not to get messages" });
  });

  it("does not let one organiser reach another's guests by typing in their number", async () => {
    await connect();
    const a = await addGuest("Sara", "+971 50 000 0001");
    await send([a]);
    const out = (await prisma.guestMessage.findFirstOrThrow({ where: { guestId: a } })).waMessageId!;
    // A second event claims the same number with its own app secret.
    const mine = fnId;
    fnId = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).json.id;
    await connect({ appSecret: "other-secret" });
    const v = { messages: [{ id: "in.x", from: "971500000001", type: "button", context: { id: out }, button: { text: "Sorry, I can't come" } }] };
    expect(await hook(v, "other-secret")).toBe(200);
    fnId = mine;
    expect((await prisma.guest.findUniqueOrThrow({ where: { id: a } })).rsvpStatus).toBe("PENDING");
  });

  it("answers Meta's address check only with the right token", async () => {
    await connect();
    const c = await prisma.whatsAppConnection.findFirstOrThrow();
    const get = (t: string) => call(webhookRoute.GET, { url: `/x?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=12345`, params: { id: c.id } });
    expect(await get(c.verifyToken)).toMatchObject({ status: 200, json: 12345 });
    expect((await get("wrong")).status).toBe(403);
  });
});

describe("entry pass and check-in", () => {
  it("gives a pass only after a yes, and counts people in once", async () => {
    await settings({ passEnabled: true });
    const id = await addGuest("Sara", "9000000001");
    const token = await tokenOf(id);
    expect((await getInvitation(token))!.passUrl).toBeNull();
    await reply(token, { answers: { [mainId]: "YES", [nikahId]: "NO" }, headcount: 3 });
    const pass = (await getInvitation(token))!.passUrl!.split("/").pop()!;
    expect(pass).not.toBe(token);
    expect(await passEvent(pass)).toBe(fnId);

    const helper = await addMember("door@test.local");
    signInAs(helper.user);
    const enter = (count: number, extra: object = {}) => post(checkInRoute.POST, { guestId: id, subFunctionId: mainId, count, ...extra });
    expect((await enter(1)).status).toBe(403);
    await prisma.membership.update({ where: { id: helper.id }, data: { canCheckIn: true } });
    const view = await doorView(await requireAccess(fnId), { subFunctionId: nikahId, pass });
    expect(view.guests[0]).toMatchObject({ name: "Sara", expected: 3, warning: "Said they are not coming" });
    expect(JSON.stringify(view)).not.toContain("9000000001");

    const both = await Promise.all([enter(2), enter(2)]); // two doors, one pass
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await enter(1)).json.inside).toBe(3);
    expect((await enter(1)).json.code).toBe("OVER_EXPECTED");
    const extra = await enter(1, { force: true });
    expect((await call(undoRoute.DELETE, { method: "DELETE", url: q(), params: { id: extra.json.id } })).status).toBe(200);
    expect((await doorView(await requireAccess(fnId), { subFunctionId: mainId })).inside).toBe(3);
  });
});

describe("plans", () => {
  it("holds the free plan to its limits without losing anything", async () => {
    await call(planRoute.PUT, { method: "PUT", url: "/x", params: { key: "FREE" }, body: { name: "Free", price: "", maxGuests: 2, maxApprovedMembers: 5, maxSubFunctions: 4, features: ["RSVP", "MESSAGES"] } });
    await addGuest("One", "9000000001");
    await addGuest("Two", "9000000002");
    await addGuest("Three", "9000000003"); // still on Pro
    expect((await plan("FREE")).status).toBe(200);
    const more = await post(guestsRoute.POST, { name: "Four", phone: "9000000004", subFunctionIds: [mainId] });
    expect(more.json.code).toBe("ENTITLEMENT_LIMIT");
    const bulk = await post(bulkRoute.POST, { rows: [{ name: "Five", phone: "9000000005", subFunctionIds: [mainId] }] });
    expect(bulk.json.code).toBe("ENTITLEMENT_LIMIT");
    expect(await prisma.guest.count()).toBe(3);
    expect((await settings({ passEnabled: true })).json.code).toBe("PLAN_FEATURE");
    expect((await settings({ askAll: ["diet"] })).json.code).toBe("PLAN_FEATURE");
    await plan("LITE");
    expect((await settings({ passEnabled: true })).status).toBe(200);
    expect((await settings({ aiEnabled: true })).json.code).toBe("PLAN_FEATURE");
  });

  it("falls back to free after the paid period", async () => {
    await plan("PRO", "2020-01-01");
    expect((await getEntitlement(prisma, fnId)).planKey).toBe("FREE");
    await plan("PRO", "2090-01-01");
    expect(await getEntitlement(prisma, fnId)).toMatchObject({ planKey: "PRO", maxGuests: null });
  });

  it("lets people create free events only when sign-up is open, and only the owner sets plans", async () => {
    const user = await makeUser("new@test.local", "New Host");
    const create = () => call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING });
    const site = (body: object) => call(siteRoute.PUT, { method: "PUT", url: "/x", body: { openSignup: true, maxEventsPerUser: 1, currency: "aed", ...body } });
    signInAs(user);
    expect((await create()).status).toBe(403);
    expect((await site({})).status).toBe(403);
    signInAs(admin);
    expect((await site({})).status).toBe(200);
    signInAs(user);
    const mine = (await create()).json.id as string;
    expect((await create()).status).toBe(403); // one each
    expect((await getEntitlement(prisma, mine)).planKey).toBe("FREE");
    const access = await requireAccess(mine);
    expect(access.membership.role).toBe("OWNER");
    expect(access.perms).toMatchObject({ canManageSettings: true, isSuperAdmin: false });
    await expect(requireAccess(fnId)).rejects.toMatchObject({ status: 404 }); // not someone else's event
    expect((await call(eventPlanRoute.PATCH, { method: "PATCH", url: "/x", params: { id: mine }, body: { planKey: "PRO", planUntil: "" } })).status).toBe(403);
    // Asking for a plan changes nothing by itself, and the plan cannot be slipped in through settings.
    await call(planRequestRoute.POST, { method: "POST", url: q(mine), body: { planKey: "PRO" } });
    await call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id: mine }, body: { planKey: "PRO" } });
    expect(await prisma.eventFunction.findUniqueOrThrow({ where: { id: mine } })).toMatchObject({ planKey: "FREE", planRequest: "PRO" });
  });
});
