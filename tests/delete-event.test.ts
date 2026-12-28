import { beforeEach, expect, it } from "vitest";
import * as functionsRoute from "@/app/api/functions/route";
import * as functionRoute from "@/app/api/functions/[id]/route";
import * as guestsRoute from "@/app/api/guests/route";
import { prisma } from "@/lib/db";
import { sameName } from "@/lib/same-name";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

let a: string;
let b: string;

beforeEach(async () => {
  await resetDb();
  signInAs(await makeUser(ADMIN_EMAIL));
  const create = async () => {
    const id = (await call(functionsRoute.POST, { method: "POST", url: "/x", body: WEDDING })).json.id as string;
    const main = await prisma.subFunction.findFirstOrThrow({ where: { functionId: id, isMain: true } });
    const added = await call(guestsRoute.POST, { method: "POST", url: `/x?functionId=${id}`, body: { name: "Sara", phone: "9000000001", subFunctionIds: [main.id] } });
    expect(added.status).toBeLessThan(300);
    const guest = await prisma.guest.findFirstOrThrow({ where: { functionId: id } });
    const base = { functionId: id, membershipId: guest.addedByMembershipId };
    await prisma.guest.create({ data: { functionId: id, name: "Removed", phoneRaw: "1", phoneE164: "1", phoneMatchKey: "1", addedByMembershipId: guest.addedByMembershipId, deletedAt: new Date() } });
    await prisma.guestMessage.create({ data: { functionId: id, guestId: guest.id, direction: "IN", kind: "MESSAGE", channel: "WEB", body: "Hi" } });
    await prisma.arrangement.create({ data: { functionId: id, guestId: guest.id, type: "hotel", assigneeId: guest.addedByMembershipId } });
    await prisma.checkIn.create({ data: { ...base, guestId: guest.id, subFunctionId: main.id, count: 1 } });
    await prisma.importBatch.create({ data: { ...base, fileName: "x", rowCount: 1, addedCount: 1, skippedCount: 0, errorCount: 0 } });
    await prisma.inviteLink.create({ data: { functionId: id, token: `i-${id}`, role: "CONTRIBUTOR", createdById: "x" } });
    const link = await prisma.selfAddLink.create({ data: { functionId: id, token: `s-${id}`, createdByMembershipId: guest.addedByMembershipId } });
    await prisma.guestRequest.create({ data: { functionId: id, linkId: link.id, name: "R", phoneRaw: "2" } });
    await prisma.whatsAppConnection.create({ data: { functionId: id, phoneNumberId: "1", wabaId: "1", tokenBox: "x", appSecretBox: "x", verifyToken: "x" } });
    await prisma.inviteCard.create({ data: { functionId: id, name: "Card", token: `c-${id}`, mime: "image/png", size: 1, data: new Uint8Array([1]) } });
    await prisma.functionRelative.create({ data: { functionId: id, name: "R", relation: "Aunt", side: "BRIDE" } });
    await prisma.aiUsage.create({ data: { ...base, model: "x", inputTokens: 1, outputTokens: 1, costUsd: 2 } });
    await prisma.aiKey.create({ data: { functionId: id, provider: "GEMINI", keyBox: "x", ending: "x", addedBy: "A" } });
    const helper = await prisma.user.create({ data: { name: "Helper" } });
    await prisma.helperInvite.create({ data: { functionId: id, token: `h-${id}`, name: "Helper", phoneE164: "+971500000009", userId: helper.id, createdByMembershipId: guest.addedByMembershipId } });
    await prisma.membership.create({ data: { functionId: id, userId: helper.id, role: "CONTRIBUTOR", status: "APPROVED", displayName: "Helper" } });
    return id;
  };
  [a, b] = [await create(), await create()];
});

const remove = (id: string, confirmName: unknown = "Demo Wedding") => call(functionRoute.DELETE, { method: "DELETE", url: "/x", params: { id }, body: { confirmName } });

/** Rows per table that belong to an event. Finds the tables itself, so new ones are covered too. */
async function rows(id: string) {
  const tables = await prisma.$queryRawUnsafe<{ t: string }[]>(`SELECT table_name::text AS t FROM information_schema.columns WHERE column_name = 'functionId' AND table_schema = current_schema()::text`);
  const out: Record<string, number> = {};
  for (const { t } of tables) out[t] = (await prisma.$queryRawUnsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${t}" WHERE "functionId" = $1`, id))[0].n;
  return out;
}

it("deletes everything of that event, removed guests too, and nothing of others", async () => {
  const before = await rows(b);
  expect(Object.entries(await rows(a)).filter(([, n]) => n === 0)).toEqual([]); // every table is really tested
  expect((await remove(a, " demo  wedding ")).status).toBe(200);
  expect(Object.entries(await rows(a)).filter(([, n]) => n > 0)).toEqual([]);
  expect(await rows(b)).toEqual(before);
  expect(await prisma.eventFunction.count()).toBe(1);
  expect(await prisma.user.count()).toBe(2); // the organiser, and the other event's helper
  expect((await prisma.aiUsage.aggregate({ _sum: { costUsd: true } }))._sum.costUsd).toBe(4); // the monthly limit still counts it
  expect((await remove(a)).status).toBe(404);
});

it("needs the event's name", async () => {
  for (const wrong of ["", "Demo", null, 5]) expect((await remove(a, wrong)).status).toBe(422);
  expect(await prisma.eventFunction.count()).toBe(2);
  expect(sameName("sara’s  Day", "Sara's day")).toBe(true);
  expect(sameName("", "Sara")).toBe(false);
});

it("is only for the organiser of that event", async () => {
  const as = async (role: "OWNER" | "FUNCTION_MANAGER" | "CONTRIBUTOR", status: "APPROVED" | "PENDING" = "APPROVED") => {
    const u = await makeUser(`${role}-${status}@test.local`.toLowerCase());
    await prisma.membership.create({ data: { functionId: a, userId: u.id, role, status, displayName: role } });
    signInAs(u);
  };
  signInAs(null);
  expect((await remove(a)).status).toBe(401);
  signInAs(await makeUser("stranger@test.local"));
  expect((await remove(a)).status).toBe(404);
  await as("FUNCTION_MANAGER");
  expect((await remove(a)).status).toBe(403);
  await as("CONTRIBUTOR");
  expect((await remove(a)).status).toBe(403);
  await as("OWNER", "PENDING");
  expect((await remove(a)).status).toBe(403);
  expect(await prisma.eventFunction.count()).toBe(2);
  await as("OWNER");
  expect((await remove(b)).status).toBe(404);
  expect((await remove(a)).status).toBe(200);
});
