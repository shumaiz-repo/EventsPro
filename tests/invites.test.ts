import { beforeEach, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { requireAccess } from "@/lib/access";
import * as functionsRoute from "@/app/api/functions/route";
import * as functionRoute from "@/app/api/functions/[id]/route";
import * as guestsRoute from "@/app/api/guests/route";
import * as cardsRoute from "@/app/api/cards/route";
import * as cardRoute from "@/app/api/cards/[id]/route";
import * as fileRoute from "@/app/card/[token]/file/route";
import * as markRoute from "@/app/api/invitations/mark/route";
import * as queueRoute from "@/app/api/invitations/queue/route";
import * as sharedRoute from "@/app/api/invitations/shared/route";
import { listCards } from "@/lib/services/cards";
import { inviteHistory, inviteOverview } from "@/lib/services/invite-flow";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

let admin: { id: string };
let fnId: string;
let mainId: string;
let father: string;
const post = (h: unknown, body: object) => call(h, { method: "POST", url: `/x?functionId=${fnId}`, body });
const settings = (body: object) => call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id: fnId }, body });
const add = async (name: string, phone: string, extra: object = {}) => {
  const r = await post(guestsRoute.POST, { name, phone, subFunctionIds: [mainId], ...extra });
  expect(r.status).toBe(200);
  return r.json.guest.id as string;
};
const upload = (bytes: number[] | Uint8Array, name = "Wedding card.pdf", type = "application/pdf") => {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(bytes)], name, { type }));
  return call(cardsRoute.POST, { method: "POST", url: `/x?functionId=${fnId}`, form });
};
const PDF = [...Buffer.from("%PDF-1.7 card")];
const guest = (id: string) => prisma.guest.findUniqueOrThrow({ where: { id } });
async function helper(role: "CONTRIBUTOR" | "FUNCTION_MANAGER" = "CONTRIBUTOR") {
  const u = await makeUser(`${role}@test.local`.toLowerCase());
  await prisma.membership.create({ data: { functionId: fnId, userId: u.id, role, status: "APPROVED", displayName: "Helper" } });
  return u;
}

beforeEach(async () => {
  await resetDb();
  signInAs((admin = await makeUser(ADMIN_EMAIL)));
  fnId = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).json.id;
  mainId = (await prisma.subFunction.findFirstOrThrow({ where: { functionId: fnId, isMain: true } })).id;
  father = (await prisma.category.findFirstOrThrow({ where: { functionId: fnId, name: "Father's Family" } })).id;
});

it("keeps a card file and opens it by its secret address", async () => {
  const up = await upload(PDF);
  expect(up.json).toMatchObject({ name: "Wedding card", kind: "PDF", fileName: "Wedding card.pdf" });
  const token = up.json.file.split("/")[2];
  signInAs(null);
  const open = (t: string) => fileRoute.GET(new NextRequest("http://x/"), { params: Promise.resolve({ token: t }) });
  const res = await open(token);
  expect(res.headers.get("content-type")).toBe("application/pdf");
  expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  expect([...new Uint8Array(await res.arrayBuffer())]).toEqual(PDF);
  expect((await open("wrong")).status).toBe(404);
  signInAs(admin);
  expect((await call(cardRoute.DELETE, { method: "DELETE", url: `/x?functionId=${fnId}`, params: { id: up.json.id } })).status).toBe(200);
  expect((await open(token)).status).toBe(404);
});

it("refuses files that are not cards, unsafe links and people who may not add cards", async () => {
  expect((await upload([...Buffer.from("<html><script>1</script>")])).status).toBe(422); // called .pdf, but is not one
  expect((await upload(new Uint8Array(4 * 1024 * 1024 + 1).fill(37))).status).toBe(422);
  for (const url of ["javascript:alert(1)", "data:text/html,x", "nonsense", ""]) expect((await post(cardsRoute.POST, { name: "X", url })).status).toBe(422);
  expect((await post(cardsRoute.POST, { name: "Video", url: "example.com/card" })).json).toMatchObject({ kind: "LINK", link: "https://example.com/card" });
  signInAs(await helper());
  expect((await upload(PDF)).status).toBe(403);
  expect(await listCards(await requireAccess(fnId))).toHaveLength(1); // but may choose one
  signInAs(await makeUser("stranger@test.local"));
  expect((await upload(PDF)).status).toBe(404);
});

it("adding a guest sends and marks nothing", async () => {
  const a = await add("Sara", "9000000001");
  expect(await guest(a)).toMatchObject({ inviteStatus: "NOT_STARTED", invitedAt: null });
  expect(await prisma.guestMessage.count()).toBe(0);
});

it("goes through a group with a card, and marks only who was confirmed", async () => {
  const a = await add("Sara", "9000000001", { categoryId: father });
  const b = await add("Omar", "9000000002", { categoryId: father, whatsapp: "+971 50 000 0002" });
  await add("No number", "", { categoryId: father });
  await add("Friend", "9000000003");
  const card = (await post(cardsRoute.POST, { name: "Video", url: "https://example.com/card" })).json;
  const ask = (body: object) => post(queueRoute.POST, { categoryId: father, via: "WHATSAPP", ...body });
  expect((await ask({})).status).toBe(403); // list not final
  await settings({ isListFinalized: true });

  const q = (await ask({ cardId: card.id })).json;
  expect(q.guests.map((g: { name: string; number: string }) => [g.name, g.number])).toEqual([["Omar", "+971500000002"], ["Sara", "+919000000001"]]);
  expect(q.noNumber).toBe(1);
  expect(q.guests[0].text).toBe("Hello Omar,\n\nYou are invited to Demo Wedding on 17 January 2027 at Crescent Auditorium, Kozhikode.\n\nInvitation card:\nhttps://example.com/card\n\nHost");
  expect((await ask({ cardId: card.id, attach: true })).json.guests[0].text).not.toContain("card");
  expect((await ask({ via: "SMS" })).json.guests[0].number).toBe("+919000000002"); // the calling number
  expect((await ask({ via: "IN_PERSON" })).json.guests).toHaveLength(3);
  expect((await ask({ categoryId: "none" })).json.guests.map((g: { name: string }) => g.name)).toEqual(["Friend"]);
  expect((await ask({ cardId: "gone" })).status).toBe(404);
  expect((await guest(a)).inviteStatus).toBe("NOT_STARTED"); // looking at the list marks nobody

  expect((await post(sharedRoute.POST, { guestId: b, kind: "INVITE", via: "WHATSAPP", cardId: card.id })).status).toBe(200);
  expect(await guest(b)).toMatchObject({ inviteStatus: "SHARED", invitedVia: "WHATSAPP" });
  expect((await ask({})).json.guests.map((g: { name: string }) => g.name)).toEqual(["Sara"]);
  await post(sharedRoute.POST, { guestId: a, kind: "INVITE", via: "CALL" });

  const access = await requireAccess(fnId);
  expect(await inviteOverview(access)).toMatchObject({
    total: 4, invited: 2, notInvited: 2, noNumber: 1, via: { WHATSAPP: 1, SMS: 0, CALL: 1, IN_PERSON: 0, OTHER: 0 },
    categories: [{ name: "Father's Family", invited: 2, total: 3 }, { id: null, invited: 0, total: 1 }],
  });
  await post(markRoute.POST, { guestIds: [b], invited: false });
  expect((await inviteHistory(access, b)).map((h) => [h.text, h.by])).toEqual([["Set back to not invited", "admin"], ["Invited, WhatsApp, card: Video", "admin"]]);
  expect(await guest(b)).toMatchObject({ inviteStatus: "NOT_STARTED", invitedVia: null });
});

it("fills in the organiser's own text", async () => {
  await add("Sara", "9000000001");
  const card = (await upload(PDF)).json;
  const text = async (body: object = {}) => (await post(queueRoute.POST, { via: "WHATSAPP", ...body })).json.guests[0].text;
  await settings({ isListFinalized: true, inviteText: "Dear {name}\n\nReply here: {link}\n\nCard: {card}\n\nSee you" });
  expect(await text()).toBe("Dear Sara\n\nSee you");
  expect(await text({ cardId: card.id })).toBe(`Dear Sara\n\nCard: ${card.link}\n\nSee you`);
  await settings({ inviteText: "Come {name}! {link}" });
  expect(await text()).toBe("Come Sara!");
  await settings({ inviteGuestLink: true });
  expect(await text()).toMatch(/^Come Sara! http.+\/rsvp\//);
});

it("shows helpers only their own guests, and records how someone was marked", async () => {
  const a = await add("Sara", "9000000001");
  expect((await post(markRoute.POST, { guestIds: [a], invited: true, via: "IN_PERSON" })).json).toEqual({ updated: 1 });
  expect(await guest(a)).toMatchObject({ inviteStatus: "MANUAL", invitedVia: "IN_PERSON" });
  expect((await inviteOverview(await requireAccess(fnId))).helpers).toHaveLength(1);
  await settings({ isListFinalized: true });
  signInAs(await helper());
  const access = await requireAccess(fnId);
  expect(await inviteOverview(access)).toMatchObject({ total: 0, categories: [], helpers: [] });
  expect((await post(queueRoute.POST, { guestId: a, via: "WHATSAPP" })).status).toBe(404);
  await expect(inviteHistory(access, a)).rejects.toMatchObject({ status: 404 });
});
