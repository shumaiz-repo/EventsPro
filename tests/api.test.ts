import ExcelJS from "exceljs";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { countApprovedMembers } from "@/lib/entitlements";
import * as functionsRoute from "@/app/api/functions/route";
import * as functionRoute from "@/app/api/functions/[id]/route";
import * as profileRoute from "@/app/api/functions/[id]/profile/route";
import * as guestsRoute from "@/app/api/guests/route";
import * as guestRoute from "@/app/api/guests/[id]/route";
import * as searchRoute from "@/app/api/guests/search/route";
import * as categoriesRoute from "@/app/api/categories/route";
import * as mergeRoute from "@/app/api/categories/merge/route";
import * as invitesRoute from "@/app/api/invite-links/route";
import * as inviteRoute from "@/app/api/invite-links/[id]/route";
import * as joinRoute from "@/app/api/join/[token]/route";
import * as membersRoute from "@/app/api/members/route";
import * as memberRoute from "@/app/api/members/[id]/route";
import * as meRoute from "@/app/api/me/membership/route";
import * as reportRoute from "@/app/api/report/route";
import * as previewRoute from "@/app/api/guests/import/preview/route";
import * as templateRoute from "@/app/api/guests/template/route";
import * as commitRoute from "@/app/api/guests/import/commit/route";
import * as subFunctionsRoute from "@/app/api/sub-functions/route";
import { ADMIN_EMAIL, WEDDING, call, makeUser, resetDb, signInAs } from "./helpers";

type User = Awaited<ReturnType<typeof makeUser>>;

let admin: User;
let fnId: string;
let subs: { id: string; name: string; isMain: boolean }[];
let cats: { id: string; name: string }[];

const q = (path: string, id = fnId) => `${path}${path.includes("?") ? "&" : "?"}functionId=${id}`;
const mainId = () => subs.find((s) => s.isMain)!.id;
const nikahId = () => subs.find((s) => s.name === "Nikah")!.id;
const catId = (name: string) => cats.find((c) => c.name === name)!.id;

async function createFunction(body: object = WEDDING) {
  signInAs(admin);
  const r = await call(functionsRoute.POST, { method: "POST", url: "/api/functions", body });
  expect(r.status).toBe(200);
  return r.json.id as string;
}

/** Adds a member directly with the given status, role and flags. */
async function addMember(email: string, status: "PENDING" | "APPROVED" | "BLOCKED" = "APPROVED", extra: object = {}, functionId = fnId) {
  const user = await makeUser(email);
  const membership = await prisma.membership.create({
    data: { functionId, userId: user.id, role: "CONTRIBUTOR", status, displayName: user.name!, ...extra },
  });
  return { user, membership };
}

async function addGuest(as: User, body: object, functionId = fnId) {
  signInAs(as);
  return call(guestsRoute.POST, { method: "POST", url: q("/api/guests", functionId), body });
}

beforeEach(async () => {
  await resetDb();
  admin = await makeUser(ADMIN_EMAIL, "Super Admin");
  fnId = await createFunction();
  subs = await prisma.subFunction.findMany({ where: { functionId: fnId }, orderBy: { sortOrder: "asc" } });
  cats = await prisma.category.findMany({ where: { functionId: fnId } });
});

describe("function setup", () => {
  it("creates a wedding with presets, entitlement and Super Admin membership", async () => {
    expect(subs.map((s) => s.name)).toEqual([
      "Mailanchi / Previous Day", "Nikah", "Main Function Day (Marriage Day)", "Salkaram / Next Day",
    ]);
    expect(subs.filter((s) => s.isMain)).toHaveLength(1);
    expect(cats).toHaveLength(7);
    expect(await prisma.location.count({ where: { functionId: fnId } })).toBe(10);
    expect((await prisma.eventFunction.findUniqueOrThrow({ where: { id: fnId } })).planKey).toBe("PRO");
  });

  it("gives other types a single Main Event and generic categories", async () => {
    const id = await createFunction({ ...WEDDING, name: "Batch reunion", type: "COLLEGE_ALUMNI" });
    const s = await prisma.subFunction.findMany({ where: { functionId: id } });
    expect(s).toMatchObject([{ name: "Main Event", isMain: true }]);
    expect(await prisma.category.count({ where: { functionId: id, name: "Batchmates" } })).toBe(1);
  });

  it("requires the mandatory basics but lets the profile be skipped", async () => {
    signInAs(admin);
    const { venueName: _v, ...noVenue } = WEDDING;
    const bad = await call(functionsRoute.POST, { method: "POST", url: "/api/functions", body: noVenue });
    expect(bad.status).toBe(422);
    const withProfile = await createFunction({
      ...WEDDING,
      name: "With profile",
      profile: { brideName: "Demo Bride", groomName: "Demo Groom" },
      relatives: [{ name: "Grandpa", relation: "Grandfather", side: "BRIDE" }],
    });
    const p = await call(profileRoute.GET, { url: "/x", params: { id: withProfile } });
    expect(p.json.profile.brideName).toBe("Demo Bride");
    expect(p.json.relatives).toHaveLength(1);
  });

  it("only the Super Admin can create functions", async () => {
    const u = await makeUser("someone@test.local");
    signInAs(u);
    const r = await call(functionsRoute.POST, { method: "POST", url: "/api/functions", body: WEDDING });
    expect(r.status).toBe(403);
  });
});

describe("invite links and approval", () => {
  it("PENDING -> APPROVED flow", async () => {
    signInAs(admin);
    const link = await call(invitesRoute.POST, { method: "POST", url: q("/api/invite-links"), body: { role: "CONTRIBUTOR" } });
    expect(link.status).toBe(200);
    expect(link.json.link.url).toMatch(/^https:\/\/eventspro\.example\/join\/[\w-]{20,}$/);
    const token = link.json.link.url.split("/join/")[1];

    const guestUser = await makeUser("cousin@test.local", "Cousin");
    signInAs(guestUser);
    const joined = await call(joinRoute.POST, { method: "POST", url: "/x", params: { token } });
    expect(joined.json).toMatchObject({ functionId: fnId, status: "PENDING", role: "CONTRIBUTOR" });

    // Pending: no function data at all, but the display name can be edited.
    expect((await call(guestsRoute.GET, { url: q("/api/guests") })).json.code).toBe("PENDING");
    expect((await call(categoriesRoute.GET, { url: q("/api/categories") })).status).toBe(403);
    expect((await call(meRoute.PATCH, { method: "PATCH", url: q("/api/me/membership"), body: { displayName: "Cousin Ali" } })).status).toBe(200);

    signInAs(admin);
    const members = await call(membersRoute.GET, { url: q("/api/members") });
    const pending = members.json.members.find((m: { status: string }) => m.status === "PENDING");
    expect(pending.displayName).toBe("Cousin Ali");
    const approve = await call(memberRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: pending.id }, body: { status: "APPROVED" } });
    expect(approve.json.member.status).toBe("APPROVED");

    signInAs(guestUser);
    expect((await call(guestsRoute.GET, { url: q("/api/guests") })).status).toBe(200);
    // Joining again does not create a second membership.
    const again = await call(joinRoute.POST, { method: "POST", url: "/x", params: { token } });
    expect(again.json).toMatchObject({ alreadyMember: true, status: "APPROVED" });
  });

  it("auto-approves when the link does not require approval", async () => {
    signInAs(admin);
    const link = await call(invitesRoute.POST, { method: "POST", url: q("/api/invite-links"), body: { role: "FUNCTION_MANAGER", requiresApproval: false } });
    const token = link.json.link.url.split("/join/")[1];
    signInAs(await makeUser("manager@test.local"));
    const joined = await call(joinRoute.POST, { method: "POST", url: "/x", params: { token } });
    expect(joined.json).toMatchObject({ status: "APPROVED", role: "FUNCTION_MANAGER" });
  });

  it("refuses revoked, expired and used-up links", async () => {
    signInAs(admin);
    const mk = async (body: object) => {
      const r = await call(invitesRoute.POST, { method: "POST", url: q("/api/invite-links"), body: { role: "CONTRIBUTOR", ...body } });
      return r.json.link as { id: string; url: string };
    };
    const revoked = await mk({});
    await call(inviteRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: revoked.id }, body: { revoked: true } });
    const expired = await mk({ expiresAt: "2020-01-01" });
    const once = await mk({ maxUses: 1 });
    const tok = (l: { url: string }) => l.url.split("/join/")[1];

    signInAs(await makeUser("a@test.local"));
    expect((await call(joinRoute.POST, { method: "POST", url: "/x", params: { token: tok(revoked) } })).status).toBe(410);
    expect((await call(joinRoute.POST, { method: "POST", url: "/x", params: { token: tok(expired) } })).status).toBe(410);
    expect((await call(joinRoute.POST, { method: "POST", url: "/x", params: { token: tok(once) } })).status).toBe(200);
    signInAs(await makeUser("b@test.local"));
    expect((await call(joinRoute.POST, { method: "POST", url: "/x", params: { token: tok(once) } })).status).toBe(410);
    expect((await call(joinRoute.POST, { method: "POST", url: "/x", params: { token: "nope" } })).status).toBe(410);
  });
});

describe("entitlements", () => {
  it("counts only APPROVED memberships and blocks approval past the limit", async () => {
    await prisma.functionEntitlement.update({ where: { functionId: fnId }, data: { maxApprovedMembers: 2 } });
    const pending = await addMember("p@test.local", "PENDING");
    await addMember("b@test.local", "BLOCKED");
    const approved = await addMember("ok@test.local", "APPROVED");
    expect(await countApprovedMembers(prisma, fnId)).toBe(2); // Super Admin + one approved

    signInAs(admin);
    const r = await call(memberRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: pending.membership.id }, body: { status: "APPROVED" } });
    expect(r.status).toBe(403);
    expect(r.json.code).toBe("ENTITLEMENT_LIMIT");

    await call(memberRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: approved.membership.id }, body: { status: "BLOCKED" } });
    const r2 = await call(memberRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: pending.membership.id }, body: { status: "APPROVED" } });
    expect(r2.status).toBe(200);
  });

  it("limits sub-functions", async () => {
    await prisma.functionEntitlement.update({ where: { functionId: fnId }, data: { maxSubFunctions: 4 } });
    signInAs(admin);
    const r = await call(subFunctionsRoute.POST, { method: "POST", url: q("/api/sub-functions"), body: { name: "Dinner" } });
    expect(r.json.code).toBe("ENTITLEMENT_LIMIT");
  });
});

describe("privacy-aware search", () => {
  it("returns 403 per disabled mode and minimal cards when allowed", async () => {
    await addGuest(admin, { name: "Abdul Rahman", phone: "+971 50 123 4567", subFunctionIds: [mainId()], categoryId: catId("Friends"), notes: "secret" });
    const { user, membership } = await addMember("c@test.local");

    signInAs(user);
    const byName = await call(searchRoute.GET, { url: q("/api/guests/search?q=abdul&mode=name") });
    expect(byName.status).toBe(403);
    expect(byName.json.code).toBe("SEARCH_DISABLED");
    expect((await call(searchRoute.GET, { url: q("/api/guests/search?q=501234567&mode=phone") })).status).toBe(403);

    await prisma.membership.update({ where: { id: membership.id }, data: { canSearchExistingByName: true } });
    const ok = await call(searchRoute.GET, { url: q("/api/guests/search?q=abdul&mode=name") });
    expect(ok.status).toBe(200);
    expect(ok.json.results).toHaveLength(1);
    expect(Object.keys(ok.json.results[0]).sort()).toEqual(["addedByDisplayName", "category", "id", "location", "name", "subFunctions"]);
    expect(ok.json.results[0]).toMatchObject({ name: "Abdul Rahman", category: "Friends", addedByDisplayName: "Super Admin" });
    expect((await call(searchRoute.GET, { url: q("/api/guests/search?q=501234567&mode=phone") })).status).toBe(403);

    await prisma.membership.update({ where: { id: membership.id }, data: { canSearchExistingByPhone: true } });
    const phone = await call(searchRoute.GET, { url: q("/api/guests/search?q=050 123 4567&mode=phone") });
    expect(phone.json.results).toHaveLength(1);
  });

  it("lists only the caller's own guests without canBrowseAllGuests", async () => {
    await addGuest(admin, { name: "Admin Guest", phone: "9847000001", subFunctionIds: [mainId()] });
    const { user, membership } = await addMember("c@test.local");
    await addGuest(user, { name: "My Guest", phone: "9847000002", subFunctionIds: [mainId()] });

    signInAs(user);
    let list = await call(guestsRoute.GET, { url: q("/api/guests") });
    expect(list.json.guests.map((g: { name: string }) => g.name)).toEqual(["My Guest"]);
    const adminGuest = await prisma.guest.findFirstOrThrow({ where: { name: "Admin Guest" } });
    expect((await call(guestRoute.GET, { url: q(`/api/guests/${adminGuest.id}`), params: { id: adminGuest.id } })).status).toBe(404);

    await prisma.membership.update({ where: { id: membership.id }, data: { canBrowseAllGuests: true } });
    list = await call(guestsRoute.GET, { url: q("/api/guests") });
    expect(list.json.guests).toHaveLength(2);
  });
});

describe("duplicates, finalization and editing", () => {
  it("returns 409 on a duplicate phone and adds with force", async () => {
    await addGuest(admin, { name: "Abdul Rahman", phone: "+971 50 123 4567", subFunctionIds: [mainId()], categoryId: catId("Gulf / NRI Circle") });
    const { user } = await addMember("c@test.local");
    const dup = await addGuest(user, { name: "Abdul R", phone: "050 123 4567", subFunctionIds: [mainId()] });
    expect(dup.status).toBe(409);
    expect(dup.json.message).toBe("Already added by Super Admin — Abdul Rahman (Gulf / NRI Circle).");
    expect(dup.json.existing.phone).toBeUndefined();
    expect(dup.json.canEdit).toBe(false);

    const forced = await addGuest(user, { name: "Abdul R", phone: "050 123 4567", subFunctionIds: [mainId()], force: true });
    expect(forced.status).toBe(200);
    expect(forced.json.guest.possibleDuplicateOfId).toBeTruthy();
  });

  it("asks when the name and category are the same, whoever added the first one", async () => {
    const [father, mother] = [catId("Father's Family"), catId("Mother's Family")];
    const { user } = await addMember("c@test.local"); // may not browse or search names
    await addGuest(admin, { name: "Shabeer", phone: "9847000001", subFunctionIds: [mainId()], categoryId: father });
    const add = (body: object) => addGuest(user, { name: "Shabeer", subFunctionIds: [mainId()], ...body });

    const dup = await add({ name: " shabeer ", phone: "9847000002", categoryId: father });
    expect(dup.status).toBe(409);
    expect(dup.json).toMatchObject({ by: "NAME", message: "Shabeer is already in Father's Family, added by Super Admin." });
    expect(dup.json.existing.phone).toBeUndefined();
    expect((await add({ categoryId: father })).status).toBe(409); // without a number too
    expect((await add({ categoryId: mother })).status).toBe(200);
    expect((await add({ name: "Shabeer K", categoryId: father })).status).toBe(200);

    // Added anyway, then told apart later.
    const twin = (await add({ categoryId: father, force: true })).json.guest;
    expect(twin.possibleDuplicateOfId).toBeTruthy();
    const patch = (body: object) => call(guestRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: twin.id }, body });
    expect((await patch({ name: "Shabeer", categoryId: father, phone: "", notes: "Cousin" })).status).toBe(200); // nothing new to ask about
    expect((await patch({ name: "Shabeer K" })).status).toBe(409);
    const renamed = await patch({ name: "Shabeer Ali" });
    expect(renamed.json.guest.possibleDuplicateOfId).toBeNull();
  });

  it("blocks contributor adds when the list is finalized", async () => {
    const { user } = await addMember("c@test.local");
    const manager = await addMember("m@test.local", "APPROVED", { role: "FUNCTION_MANAGER" });
    signInAs(admin);
    await call(functionRoute.PATCH, { method: "PATCH", url: "/x", params: { id: fnId }, body: { isListFinalized: true } });

    const r = await addGuest(user, { name: "Late Guest", phone: "9847000003", subFunctionIds: [mainId()] });
    expect(r.status).toBe(403);
    expect(r.json.code).toBe("LIST_FINALIZED");
    expect((await addGuest(manager.user, { name: "Late Guest", phone: "9847000003", subFunctionIds: [mainId()] })).status).toBe(200);
  });

  it("sets headcount from the Gents / Ladies / Kids breakdown", async () => {
    const a = await addGuest(admin, { name: "Family A", phone: "9847000004", subFunctionIds: [mainId()], gentsCount: 2, ladiesCount: 1, kidsCount: 1, expectedHeadcount: 9 });
    expect(a.json.guest).toMatchObject({ expectedHeadcount: 4, gentsCount: 2, ladiesCount: 1, kidsCount: 1 });
    const b = await addGuest(admin, { name: "Family B", phone: "9847000005", subFunctionIds: [mainId()], expectedHeadcount: 3 });
    expect(b.json.guest).toMatchObject({ expectedHeadcount: 3, gentsCount: null, kidsCount: null });
  });

  it("keeps the headcount when an edit leaves it out", async () => {
    const g = (await addGuest(admin, { name: "Family D", phone: "9847000015", subFunctionIds: [mainId()], expectedHeadcount: 5 })).json.guest;
    const r = await call(guestRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: g.id }, body: { planStatus: "VERIFIED" } });
    expect(r.json.guest).toMatchObject({ planStatus: "VERIFIED", expectedHeadcount: 5 });
  });

  it("only verifiers can change plan status; contributors edit only their own guests", async () => {
    const { user, membership } = await addMember("c@test.local");
    const mine = (await addGuest(user, { name: "Mine", phone: "9847000006", subFunctionIds: [mainId()] })).json.guest;
    const theirs = (await addGuest(admin, { name: "Theirs", phone: "9847000007", subFunctionIds: [mainId()] })).json.guest;
    await prisma.membership.update({ where: { id: membership.id }, data: { canBrowseAllGuests: true } });

    signInAs(user);
    const patch = (id: string, body: object) => call(guestRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id }, body });
    expect((await patch(mine.id, { notes: "ok" })).status).toBe(200);
    expect((await patch(theirs.id, { notes: "no" })).status).toBe(403);
    expect((await patch(mine.id, { planStatus: "VERIFIED" })).status).toBe(403);
    await prisma.membership.update({ where: { id: membership.id }, data: { canVerifyGuests: true } });
    expect((await patch(mine.id, { planStatus: "VERIFIED" })).json.guest.planStatus).toBe("VERIFIED");
  });
});

describe("functionId isolation", () => {
  it("keeps members of one function out of another", async () => {
    const otherId = await createFunction({ ...WEDDING, name: "Other Wedding" });
    const otherSub = await prisma.subFunction.findFirstOrThrow({ where: { functionId: otherId, isMain: true } });
    const otherCat = await prisma.category.findFirstOrThrow({ where: { functionId: otherId } });
    const otherGuest = (await addGuest(admin, { name: "Other Guest", phone: "9847000008", subFunctionIds: [otherSub.id] }, otherId)).json.guest;

    const { user } = await addMember("c@test.local", "APPROVED", { canBrowseAllGuests: true, canSearchExistingByName: true });
    signInAs(user);
    expect((await call(guestsRoute.GET, { url: q("/api/guests", otherId) })).status).toBe(404);
    expect((await call(categoriesRoute.GET, { url: q("/api/categories", otherId) })).status).toBe(404);
    expect((await call(subFunctionsRoute.GET, { url: q("/api/sub-functions", otherId) })).status).toBe(404);
    expect((await call(profileRoute.GET, { url: "/x", params: { id: otherId } })).status).toBe(404);
    expect((await call(searchRoute.GET, { url: q("/api/guests/search?q=other&mode=name") })).json.results).toHaveLength(0);
    // Another function's guest id through my own function: not found.
    expect((await call(guestRoute.GET, { url: q("/x"), params: { id: otherGuest.id } })).status).toBe(404);
    expect((await call(guestRoute.PATCH, { method: "PATCH", url: q("/x"), params: { id: otherGuest.id }, body: { notes: "x" } })).status).toBe(404);
    // Another function's sub-function or category cannot be attached.
    expect((await addGuest(user, { name: "X", phone: "9847000009", subFunctionIds: [otherSub.id] })).status).toBe(422);
    expect((await addGuest(user, { name: "X", phone: "9847000009", subFunctionIds: [mainId()], categoryId: otherCat.id })).status).toBe(422);
  });
});

describe("categories", () => {
  it("dedupes case-insensitively, is shared with all members, and merges", async () => {
    const one = await addMember("one@test.local");
    const two = await addMember("two@test.local");
    signInAs(one.user);
    const existing = await call(categoriesRoute.POST, { method: "POST", url: q("/api/categories"), body: { name: "  friends " } });
    expect(existing.json).toMatchObject({ created: false, category: { name: "Friends" } });
    const created = await call(categoriesRoute.POST, { method: "POST", url: q("/api/categories"), body: { name: "Wedding  Crew" } });
    expect(created.json).toMatchObject({ created: true, category: { name: "Wedding Crew", createdByMembershipId: one.membership.id } });

    signInAs(two.user);
    const list = await call(categoriesRoute.GET, { url: q("/api/categories") });
    expect(list.json.categories.map((c: { name: string }) => c.name)).toContain("Wedding Crew");

    await addGuest(two.user, { name: "Crew Guy", phone: "9847000010", subFunctionIds: [mainId()], categoryId: created.json.category.id });
    signInAs(admin);
    const merged = await call(mergeRoute.POST, { method: "POST", url: q("/api/categories/merge"), body: { sourceIds: [created.json.category.id], targetId: catId("Friends") } });
    expect(merged.json).toEqual({ merged: 1, guestsMoved: 1 });
    const g = await prisma.guest.findFirstOrThrow({ where: { name: "Crew Guy" } });
    expect(g.categoryId).toBe(catId("Friends"));

    signInAs(two.user);
    expect((await call(mergeRoute.POST, { method: "POST", url: q("/api/categories/merge"), body: { sourceIds: [catId("Colleagues")], targetId: catId("Friends") } })).status).toBe(403);
  });
});

describe("event report", () => {
  it("counts heads per invited sub-function, Gents / Ladies / Kids, plates, and leaves out Excluded", async () => {
    for (const body of [
      { name: "Family A", phone: "9847000011", subFunctionIds: [mainId(), nikahId()], gentsCount: 2, ladiesCount: 1, kidsCount: 2 },
      { name: "Family B", phone: "9847000012", subFunctionIds: [mainId()], expectedHeadcount: 3 },
      { name: "Family C", phone: "9847000013", subFunctionIds: [mainId()], expectedHeadcount: 4 },
    ]) {
      expect((await addGuest(admin, body)).status).toBe(200);
    }
    await prisma.guest.updateMany({ where: { name: "Family A" }, data: { planStatus: "VERIFIED" } });
    await prisma.guest.updateMany({ where: { name: "Family C" }, data: { planStatus: "EXCLUDED" } });

    signInAs(admin);
    const r = await call(reportRoute.GET, { url: q("/api/report") });
    const main = r.json.subFunctions.find((s: { isMain: boolean }) => s.isMain);
    expect(main).toMatchObject({ households: 2, total: 8, gents: 2, ladies: 1, kids: 2, notSpecified: 3, verifiedHeads: 5, draftHeads: 3, plates: 7, platesWithBuffer: 8 });
    const nikah = r.json.subFunctions.find((s: { name: string }) => s.name === "Nikah");
    expect(nikah).toMatchObject({ households: 1, total: 5, plates: 4, platesWithBuffer: 5 });
    expect(r.json.subFunctions.find((s: { name: string }) => s.name === "Salkaram / Next Day").total).toBe(0);
    expect(r.json.excluded).toEqual({ households: 1, heads: 4 });

    const { user } = await addMember("c@test.local");
    signInAs(user);
    expect((await call(reportRoute.GET, { url: q("/api/report") })).status).toBe(403);
  });
});

describe("bulk import", () => {
  const CSV = [
    "Name,Phone,Category,Location,Invited To,Headcount,Gents,Ladies,Kids,Notes,WhatsApp",
    "Ali Family,+971 50 111 2222,Friends,Dubai,,,2,2,1,",
    "Bad Row,12,Friends,Dubai,,,,,,",
    "Same As Ali,0501112222,,,Nikah,2,,,,",
    "New Cat Person,9847000021,Wedding Crew,Mars,Nikah; Main Function Day (Marriage Day),3,,,,",
    "Existing Guest,+91 9847012345,,,,,,,,",
    "Unknown Sub,9847000022,,,Dinner,,,,,",
  ].join("\n");

  const form = (options?: object) => {
    const f = new FormData();
    f.set("file", new File([CSV], "guests.csv", { type: "text/csv" }));
    if (options) f.set("options", JSON.stringify(options));
    return f;
  };

  it("previews row statuses, then commits chosen rows", async () => {
    await addGuest(admin, { name: "Existing", phone: "9847012345", subFunctionIds: [mainId()] });
    signInAs(admin);
    const p = await call(previewRoute.POST, { method: "POST", url: q("/x"), form: form() });
    expect(p.status).toBe(200);
    expect(p.json.counts).toEqual({ total: 6, ready: 2, duplicate: 2, error: 2 });
    expect(p.json.unknownCategories).toEqual(["Wedding Crew"]);
    const byRow = Object.fromEntries(p.json.rows.map((r: { rowNumber: number }) => [r.rowNumber, r]));
    expect(byRow[2]).toMatchObject({ status: "READY", headcount: 5, invitedTo: ["Main Function Day (Marriage Day)"] });
    expect(byRow[3].errors[0].column).toBe("Phone");
    expect(byRow[4]).toMatchObject({ status: "DUPLICATE", duplicateOfRow: 2 });
    expect(byRow[5]).toMatchObject({ status: "READY", location: "Other", newCategory: true });
    expect(byRow[6].duplicateOf.addedByDisplayName).toBe("Super Admin");
    expect(byRow[7].errors[0].message).toContain("Dinner");
    expect(await prisma.guest.count()).toBe(1); // preview saves nothing

    const c = await call(commitRoute.POST, { method: "POST", url: q("/x"), form: form({ createUnknownCategories: true, addAnywayRows: [4] }) });
    expect(c.json).toMatchObject({ added: 3, skipped: 1, errors: 2 });
    expect(c.json.errorCsv).toContain("Problem");
    const ali = await prisma.guest.findFirstOrThrow({ where: { name: "Ali Family" } });
    const same = await prisma.guest.findFirstOrThrow({ where: { name: "Same As Ali" } });
    expect(same.possibleDuplicateOfId).toBe(ali.id);
    const crew = await prisma.guest.findFirstOrThrow({ where: { name: "New Cat Person" }, include: { category: true, subFunctions: true } });
    expect(crew.category?.name).toBe("Wedding Crew");
    expect(crew.subFunctions).toHaveLength(2);
    expect(await prisma.importBatch.count({ where: { functionId: fnId } })).toBe(1);
  });

  it("reads back a filled-in copy of the Excel template", async () => {
    signInAs(admin);
    const res = await templateRoute.GET(new NextRequest(`http://localhost${q("/api/guests/template?format=xlsx")}`), { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await res.arrayBuffer());
    const row = wb.getWorksheet("Guests")!.getRow(2);
    row.values = ["Excel Family", "+971 50 333 4444", "+91 98470 33344", "Friends", "Dubai", "Nikah", null, 2, 3, 1, "Vegetarian"];
    row.commit();
    const f = new FormData();
    f.set("file", new File([await wb.xlsx.writeBuffer()], "guests.xlsx"));
    const c = await call(commitRoute.POST, { method: "POST", url: q("/x"), form: f });
    expect(c.json).toMatchObject({ added: 1, skipped: 0, errors: 0 });
    const g = await prisma.guest.findFirstOrThrow({ where: { name: "Excel Family" }, include: { category: true, location: true, subFunctions: true } });
    expect(g).toMatchObject({ phoneE164: "+971503334444", waE164: "+919847033344", expectedHeadcount: 6, notes: "Vegetarian", category: { name: "Friends" }, location: { name: "Dubai" } });
    expect(g.subFunctions.map((s) => s.subFunctionId)).toEqual([nikahId()]);
  });

  it("is blocked for contributors once finalized", async () => {
    const { user } = await addMember("c@test.local");
    await prisma.eventFunction.update({ where: { id: fnId }, data: { isListFinalized: true } });
    signInAs(user);
    const p = await call(previewRoute.POST, { method: "POST", url: q("/x"), form: form() });
    expect(p.json.code).toBe("LIST_FINALIZED");
  });
});
