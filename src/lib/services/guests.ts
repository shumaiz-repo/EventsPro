import { Prisma, type PlanStatus } from "@prisma/client";
import { prisma, type Tx } from "../db";
import { ApiError, errors } from "../http";
import { assertContributorCanWrite, requireManager, type Access } from "../access";
import { duplicateMessage, sameNameMatch, type SameBy } from "../duplicates";
import { NOT_INVITED } from "../invite-status";
import { normalizePhone, numberColumns, phoneSearchFragment, waNumber } from "../phone";
import { assertCanAddGuests, getEntitlement } from "../entitlements";
import { QUESTIONS, cleanPreferences, customQuestionsOf, type Preferences } from "../preferences";
import { syncArrangements } from "./care";
import {
  guestCreateSchema,
  guestUpdateSchema,
  guestVerifySchema,
  PLAN_STATUSES,
} from "../validation";

export const guestInclude = {
  category: { select: { id: true, name: true } },
  location: { select: { id: true, name: true } },
  addedBy: { select: { id: true, displayName: true } },
  subFunctions: { include: { subFunction: { select: { id: true, name: true, sortOrder: true } } } },
} satisfies Prisma.GuestInclude;

export type GuestWithRefs = Prisma.GuestGetPayload<{ include: typeof guestInclude }>;

function sortedSubFunctions(g: GuestWithRefs) {
  return g.subFunctions
    .map((s) => s.subFunction)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map(({ id, name }) => ({ id, name }));
}

export function canEditGuest(access: Access, g: { addedByMembershipId: string }): boolean {
  if (access.perms.canEditAnyGuest) return true;
  if (g.addedByMembershipId !== access.membership.id) return false;
  return !(access.fn.isListFinalized && access.membership.role === "CONTRIBUTOR");
}

export function toGuestDto(access: Access, g: GuestWithRefs) {
  return {
    id: g.id,
    name: g.name,
    phone: g.phoneRaw,
    phoneE164: g.phoneE164,
    /** Filled only when WhatsApp is on another number. */
    whatsapp: g.waRaw ?? "",
    whatsappE164: waNumber(g),
    category: g.category,
    location: g.location,
    expectedHeadcount: g.expectedHeadcount,
    gentsCount: g.gentsCount,
    ladiesCount: g.ladiesCount,
    kidsCount: g.kidsCount,
    notes: g.notes,
    planStatus: g.planStatus,
    addedBy: g.addedBy,
    subFunctions: sortedSubFunctions(g),
    isSpecial: g.isSpecial,
    preferences: (g.preferences ?? {}) as Preferences,
    askExtra: g.askExtra,
    rsvpStatus: g.rsvpStatus,
    rsvpHeadcount: g.rsvpHeadcount,
    inviteStatus: g.inviteStatus,
    invitedVia: g.invitedVia,
    invitedAt: g.invitedAt?.toISOString() ?? null,
    possibleDuplicateOfId: g.possibleDuplicateOfId,
    createdAt: g.createdAt.toISOString(),
    canEdit: canEditGuest(access, g),
  };
}
export type GuestDto = ReturnType<typeof toGuestDto>;

/** The only guest data shown to someone who did not add the guest and cannot browse all. */
export function minimalCard(g: GuestWithRefs) {
  return {
    id: g.id,
    name: g.name,
    category: g.category?.name ?? null,
    location: g.location?.name ?? null,
    subFunctions: sortedSubFunctions(g).map((s) => s.name),
    addedByDisplayName: g.addedBy.displayName,
  };
}
export type MinimalCard = ReturnType<typeof minimalCard>;

// ---------- Headcount ----------

interface CountsIn {
  expectedHeadcount?: number | null;
  gentsCount?: number | null;
  ladiesCount?: number | null;
  kidsCount?: number | null;
}

/** When any of Gents / Ladies / Kids is given, the headcount becomes their sum. */
export function computeHeadcount(c: CountsIn) {
  const hasBreakdown = [c.gentsCount, c.ladiesCount, c.kidsCount].some((v) => v !== null && v !== undefined);
  if (!hasBreakdown) {
    return { expectedHeadcount: c.expectedHeadcount ?? 1, gentsCount: null, ladiesCount: null, kidsCount: null };
  }
  const gentsCount = c.gentsCount ?? 0;
  const ladiesCount = c.ladiesCount ?? 0;
  const kidsCount = c.kidsCount ?? 0;
  const total = gentsCount + ladiesCount + kidsCount;
  if (total < 1) throw errors.invalid("Gents, Ladies and Kids must add up to at least 1.");
  if (total > 50) throw errors.invalid("A household can have at most 50 people.");
  return { expectedHeadcount: total, gentsCount, ladiesCount, kidsCount };
}

// ---------- References belong to this function ----------

export async function assertRefsInFunction(
  db: Tx,
  functionId: string,
  refs: { subFunctionIds?: string[]; categoryId?: string | null; locationId?: string | null },
) {
  if (refs.subFunctionIds) {
    const ids = [...new Set(refs.subFunctionIds)];
    const n = await db.subFunction.count({ where: { functionId, id: { in: ids } } });
    if (n !== ids.length) throw errors.invalid("Unknown sub-function.", { field: "subFunctionIds" });
  }
  if (refs.categoryId) {
    const n = await db.category.count({ where: { functionId, id: refs.categoryId } });
    if (!n) throw errors.invalid("Unknown category.", { field: "categoryId" });
  }
  if (refs.locationId) {
    const n = await db.location.count({ where: { functionId, id: refs.locationId } });
    if (!n) throw errors.invalid("Unknown location.", { field: "locationId" });
  }
}

/** A case-insensitive "equals" runs as ILIKE, where % and _ would match anything. */
const likeText = (s: string) => s.replace(/[\\%_]/g, "\\$&");

const NO_NUMBER = { phoneMatchKey: "", waMatchKey: null } satisfies Prisma.GuestWhereInput;

/** Someone who may not search by name only learns about names they added themselves. */
export const seesNameOf = (access: Access, g: { addedByMembershipId: string }) =>
  access.perms.canBrowseAll || access.perms.canSearchName || g.addedByMembershipId === access.membership.id;

const matchKeys = (n: { phoneMatchKey: string; waMatchKey: string | null }) => [n.phoneMatchKey, n.waMatchKey].filter((k): k is string => !!k);

type Duplicate = { guest: GuestWithRefs; by: SameBy };

/** By either number first, then by name and category (see src/lib/duplicates.ts). */
async function findDuplicate(
  access: Access,
  keys: string[],
  person: { name: string; categoryId: string | null; hasNumber: boolean } | null,
  excludeId?: string,
): Promise<Duplicate | null> {
  const find = (where: Prisma.GuestWhereInput, take: number) =>
    prisma.guest.findMany({
      where: { AND: [where, { functionId: access.fn.id, deletedAt: null, ...(excludeId ? { id: { not: excludeId } } : {}) }] },
      include: guestInclude,
      orderBy: { createdAt: "asc" },
      take,
    });
  if (keys.length) {
    const [guest] = await find({ OR: [{ phoneMatchKey: { in: keys } }, { waMatchKey: { in: keys } }] }, 1);
    if (guest) return { guest, by: "NUMBER" };
  }
  if (!person) return null;
  const me = { category: person.categoryId, hasNumber: person.hasNumber };
  const guest = (await find({ name: { equals: likeText(person.name), mode: "insensitive" } }, 100)).find((g) => {
    const match = sameNameMatch(me, { category: g.categoryId, hasNumber: !!waNumber(g) });
    return match === "SURE" || (match === "MAYBE" && seesNameOf(access, g));
  });
  return guest ? { guest, by: "NAME" } : null;
}

function readNumber(raw: string | null | undefined, access: Access, field: "phone" | "whatsapp") {
  if (!raw?.trim()) return null;
  const n = normalizePhone(raw, access.fn.defaultCountryCode);
  if (!n.valid) throw errors.invalid(field === "phone" ? "Enter a valid phone number, or leave it empty." : "Enter a valid WhatsApp number, or leave it empty.", { field });
  return n;
}

function duplicateError(access: Access, { guest: existing, by }: Duplicate) {
  const card = minimalCard(existing);
  return new ApiError(409, "DUPLICATE", duplicateMessage(card, by), {
    by,
    existing: card,
    canEdit: canEditGuest(access, existing),
  });
}

// ---------- List ----------

const SHOW = ["NOT_INVITED", "INVITED", "NO_NUMBER"] as const;

export interface GuestFilters {
  subFunctionId?: string;
  categoryId?: string;
  locationId?: string;
  planStatus?: PlanStatus;
  addedBy?: string;
  show?: (typeof SHOW)[number];
  q?: string;
  sort?: "name" | "newest";
}

export function filtersFrom(sp: URLSearchParams | Record<string, string | string[] | undefined>): GuestFilters {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    const s = Array.isArray(v) ? v[0] : v;
    return s && s.trim() ? s.trim() : undefined;
  };
  const planStatus = get("planStatus");
  const show = get("show") as GuestFilters["show"];
  return {
    subFunctionId: get("subFunctionId"),
    categoryId: get("categoryId"),
    locationId: get("locationId"),
    planStatus: PLAN_STATUSES.includes(planStatus as PlanStatus) ? (planStatus as PlanStatus) : undefined,
    addedBy: get("addedBy"),
    show: show && SHOW.includes(show) ? show : undefined,
    q: get("q"),
    sort: get("sort") === "newest" ? "newest" : "name",
  };
}

export function guestWhere(access: Access, f: GuestFilters): Prisma.GuestWhereInput {
  const where: Prisma.GuestWhereInput = { functionId: access.fn.id, deletedAt: null };
  // Without browse-all, a member only ever lists the guests they added.
  if (!access.perms.canBrowseAll) where.addedByMembershipId = access.membership.id;
  else if (f.addedBy) where.addedByMembershipId = f.addedBy;
  if (f.subFunctionId) where.subFunctions = { some: { subFunctionId: f.subFunctionId } };
  if (f.categoryId) where.categoryId = f.categoryId === "none" ? null : f.categoryId;
  if (f.locationId) where.locationId = f.locationId === "none" ? null : f.locationId;
  if (f.planStatus) where.planStatus = f.planStatus;
  if (f.show === "NOT_INVITED") where.inviteStatus = { in: NOT_INVITED };
  if (f.show === "INVITED") where.inviteStatus = { notIn: NOT_INVITED };
  if (f.show === "NO_NUMBER") Object.assign(where, NO_NUMBER);
  if (f.q) {
    const frag = phoneSearchFragment(f.q);
    where.OR = [
      { name: { contains: f.q, mode: "insensitive" } },
      ...(frag.length >= 4 ? [{ phoneMatchKey: { contains: frag } }, { waMatchKey: { contains: frag } }] : []),
    ];
  }
  return where;
}

export async function listGuests(access: Access, f: GuestFilters = {}) {
  const guests = await prisma.guest.findMany({
    where: guestWhere(access, f),
    include: guestInclude,
    orderBy: f.sort === "newest" ? { createdAt: "desc" } : { name: "asc" },
    take: 5000,
  });
  return guests.map((g) => toGuestDto(access, g));
}

// ---------- Create / read / update ----------

export async function createGuest(access: Access, input: unknown) {
  assertContributorCanWrite(access);
  const data = guestCreateSchema.parse(input);
  const functionId = access.fn.id;
  const name = data.name.replace(/\s+/g, " ");
  const numbers = numberColumns(readNumber(data.phone, access, "phone"), readNumber(data.whatsapp, access, "whatsapp"));
  await assertRefsInFunction(prisma, functionId, data);
  const counts = computeHeadcount(data);

  // Always checked, whatever the caller's search permissions.
  const existing = await findDuplicate(access, matchKeys(numbers), { name, categoryId: data.categoryId ?? null, hasNumber: !!waNumber(numbers) });
  if (existing && !data.force) throw duplicateError(access, existing);
  await assertCanAddGuests(prisma, functionId, 1);
  const extras = await organiserExtras(access, data, {});

  const created = await prisma.guest.create({
    data: {
      ...extras,
      functionId,
      name,
      ...numbers,
      categoryId: data.categoryId ?? null,
      locationId: data.locationId ?? null,
      ...counts,
      notes: data.notes ?? null,
      addedByMembershipId: access.membership.id,
      possibleDuplicateOfId: existing?.guest.id ?? null,
      subFunctions: {
        create: [...new Set(data.subFunctionIds)].map((subFunctionId) => ({ subFunctionId, functionId })),
      },
    },
  });
  await syncArrangements(prisma, created.id, {});
  return toGuestDto(access, await loadGuest(access, created.id));
}

/** Special-guest fields, kept only when the event's plan has them. */
async function organiserExtras(
  access: Access,
  data: { isSpecial?: boolean; preferences?: Record<string, unknown>; askExtra?: string[] },
  old: Preferences,
) {
  if (data.isSpecial === undefined && data.preferences === undefined && data.askExtra === undefined) return {};
  const ent = await getEntitlement(prisma, access.fn.id);
  const out: { isSpecial?: boolean; preferences?: Prisma.InputJsonValue; askExtra?: string[] } = {};
  if (data.isSpecial !== undefined && ent.features.has("SPECIAL_CARE")) out.isSpecial = data.isSpecial;
  if (ent.features.has("PREFERENCES")) {
    if (data.askExtra) out.askExtra = [...new Set(data.askExtra)];
    if (data.preferences) {
      out.preferences = cleanPreferences(old, data.preferences, QUESTIONS.map((q) => q.key), customQuestionsOf(access.fn.customQuestions)) as Prisma.InputJsonValue;
    }
  }
  return out;
}

export async function loadGuest(access: Access, id: string) {
  const g = await prisma.guest.findFirst({
    where: { id, functionId: access.fn.id, deletedAt: null },
    include: guestInclude,
  });
  if (!g) throw errors.notFound("Guest not found.");
  if (!access.perms.canBrowseAll && g.addedByMembershipId !== access.membership.id) {
    throw errors.notFound("Guest not found.");
  }
  return g;
}

export async function getGuest(access: Access, id: string) {
  return toGuestDto(access, await loadGuest(access, id));
}

export async function updateGuest(access: Access, id: string, input: unknown) {
  const g = await loadGuest(access, id);
  const data = guestUpdateSchema.parse(input);
  const functionId = access.fn.id;
  const { planStatus, force, ...fields } = data;
  const editsFields = Object.values(fields).some((v) => v !== undefined);

  if (editsFields && !canEditGuest(access, g)) {
    if (g.addedByMembershipId === access.membership.id) assertContributorCanWrite(access);
    throw errors.forbidden("You can only edit guests you added.");
  }
  if (planStatus && planStatus !== g.planStatus && !access.perms.canVerify) {
    throw errors.forbidden("You cannot change the verification status.");
  }

  const oldPreferences = (g.preferences ?? {}) as Preferences;
  const update: Prisma.GuestUncheckedUpdateInput = await organiserExtras(access, fields, oldPreferences);
  if (fields.name) update.name = fields.name.replace(/\s+/g, " ");
  let numbers: ReturnType<typeof numberColumns> | null = null;
  if (fields.phone !== undefined || fields.whatsapp !== undefined) {
    const saved = (raw: string | null, e164: string | null) => (e164 ? { ...normalizePhone(e164), raw: raw ?? e164 } : null);
    numbers = numberColumns(
      fields.phone === undefined ? saved(g.phoneRaw, g.phoneE164) : readNumber(fields.phone, access, "phone"),
      fields.whatsapp === undefined ? saved(g.waRaw, g.waE164) : readNumber(fields.whatsapp, access, "whatsapp"),
    );
    // The old link may have gone to the wrong person, so it stops working. A first number changes nothing,
    // and someone who was called or visited stays invited.
    if (waNumber(g) && waNumber(numbers) !== waNumber(g)) {
      update.rsvpToken = null;
      update.passToken = null;
      update.waOptOut = false;
      if (g.inviteStatus !== "MANUAL") {
        update.inviteStatus = "NOT_STARTED";
        update.invitedVia = null;
        update.invitedAt = null;
      }
    }
    Object.assign(update, numbers);
  }
  // Only what changed is checked again, so an old "add anyway" is not asked about on every save.
  const person = {
    name: (update.name as string | undefined) ?? g.name,
    categoryId: fields.categoryId === undefined ? g.categoryId : fields.categoryId,
    hasNumber: !!waNumber(numbers ?? g),
  };
  const added = matchKeys(numbers ?? g).filter((k) => !matchKeys(g).includes(k));
  const renamed = person.name.toLowerCase() !== g.name.toLowerCase() || person.categoryId !== g.categoryId;
  if (added.length || renamed || numbers) {
    const existing = await findDuplicate(access, added, renamed ? person : null, g.id);
    if (existing && !force) throw duplicateError(access, existing);
    // A new second name or number can settle an old "possible duplicate".
    const still = existing ?? (g.possibleDuplicateOfId ? await findDuplicate(access, matchKeys(numbers ?? g), person, g.id) : null);
    update.possibleDuplicateOfId = still?.guest.id ?? null;
  }
  await assertRefsInFunction(prisma, functionId, fields);
  if (fields.categoryId !== undefined) update.categoryId = fields.categoryId;
  if (fields.locationId !== undefined) update.locationId = fields.locationId;
  if (fields.notes !== undefined) update.notes = fields.notes;
  const countKeys = ["expectedHeadcount", "gentsCount", "ladiesCount", "kidsCount"] as const;
  if (countKeys.some((k) => k in (input as object) && fields[k] !== undefined)) {
    const pick = <K extends (typeof countKeys)[number]>(k: K) =>
      k in (input as object) ? fields[k] : g[k];
    Object.assign(
      update,
      computeHeadcount({
        expectedHeadcount: pick("expectedHeadcount"),
        gentsCount: pick("gentsCount"),
        ladiesCount: pick("ladiesCount"),
        kidsCount: pick("kidsCount"),
      }),
    );
  }
  if (planStatus) update.planStatus = planStatus;

  const updated = await prisma.$transaction(async (tx) => {
    if (fields.subFunctionIds) {
      // Parts that stay keep the guest's answer.
      await tx.guestSubFunction.deleteMany({ where: { guestId: g.id, subFunctionId: { notIn: fields.subFunctionIds } } });
      await tx.guestSubFunction.createMany({
        data: [...new Set(fields.subFunctionIds)].map((subFunctionId) => ({ subFunctionId, functionId, guestId: g.id })),
        skipDuplicates: true,
      });
    }
    const saved = await tx.guest.update({ where: { id: g.id }, data: update, include: guestInclude });
    if (fields.preferences) await syncArrangements(tx, g.id, oldPreferences);
    return saved;
  });
  return toGuestDto(access, updated);
}

export async function deleteGuest(access: Access, id: string) {
  requireManager(access);
  const g = await loadGuest(access, id);
  await prisma.guest.update({ where: { id: g.id }, data: { deletedAt: new Date() } });
  return { ok: true };
}

export async function verifyGuests(access: Access, input: unknown) {
  if (!access.perms.canVerify) throw errors.forbidden("You cannot change the verification status.");
  const { guestIds, planStatus } = guestVerifySchema.parse(input);
  const r = await prisma.guest.updateMany({
    where: { functionId: access.fn.id, deletedAt: null, id: { in: guestIds } },
    data: { planStatus },
  });
  return { updated: r.count };
}

// ---------- Privacy-aware search ----------

export async function searchGuests(access: Access, q: string, mode: string) {
  if (mode !== "name" && mode !== "phone") throw errors.invalid("mode must be name or phone.");
  if (mode === "name" && !access.perms.canSearchName) {
    throw new ApiError(403, "SEARCH_DISABLED", "Search by name is turned off for you.");
  }
  if (mode === "phone" && !access.perms.canSearchPhone) {
    throw new ApiError(403, "SEARCH_DISABLED", "Search by phone is turned off for you.");
  }
  const term = (q ?? "").trim();
  let where: Prisma.GuestWhereInput;
  if (mode === "name") {
    if (term.length < 2) return { results: [] };
    where = { name: { contains: term, mode: "insensitive" } };
  } else {
    const frag = phoneSearchFragment(term);
    if (frag.length < 6) return { results: [] };
    where = { OR: [{ phoneMatchKey: { contains: frag } }, { waMatchKey: { contains: frag } }] };
  }
  const guests = await prisma.guest.findMany({
    where: { functionId: access.fn.id, deletedAt: null, ...where },
    include: guestInclude,
    orderBy: { name: "asc" },
    take: 20,
  });
  return { results: guests.map(minimalCard) };
}
