import type { Prisma } from "@prisma/client";
import { prisma, type Tx } from "../db";
import { errors } from "../http";
import { requireManager, type Access } from "../access";
import { assertFeature, getEntitlement } from "../entitlements";
import { ARRANGE_KEYS, QUESTIONS, arrangementLabel, customQuestionsOf, describePreferences, type Preferences } from "../preferences";
import { arrangementCreateSchema, arrangementUpdateSchema } from "../validation";

// Arrangements for special guests: hotel, pickup, drop and so on.
// A manager gives each one to any approved member, who then sees and updates it.

/** Keeps the team's tasks in step with what the guest asked for. Call it after the guest is saved. */
export async function syncArrangements(db: Tx, guestId: string, old: Preferences): Promise<void> {
  const guest = await db.guest.findUniqueOrThrow({ where: { id: guestId }, include: { arrangements: true } });
  const now = (guest.preferences ?? {}) as Preferences;
  const declined = guest.rsvpStatus === "NO";
  if (!guest.arrangements.length && !ARRANGE_KEYS.some((k) => now[k] === "yes")) return;
  if (!(await getEntitlement(db, guest.functionId)).features.has("SPECIAL_CARE")) return;

  for (const q of QUESTIONS.filter((x) => x.arrange)) {
    const task = guest.arrangements.find((a) => a.type === q.key);
    const wanted = now[q.key] === "yes" && !declined;
    if (wanted && !task) {
      await db.arrangement.create({ data: { functionId: guest.functionId, guestId, type: q.key } });
    } else if (wanted && task?.status === "CANCELLED") {
      await db.arrangement.update({ where: { id: task.id }, data: { status: "NEW", changed: true } });
    } else if (wanted && task && (q.details ?? []).some((d) => old[d.key] !== now[d.key])) {
      // Already booked, but the dates or places are different now.
      await db.arrangement.update({
        where: { id: task.id },
        data: { changed: task.status !== "NEW", ...(task.status === "ARRANGED" ? { status: "IN_PROGRESS" } : {}) },
      });
    } else if (!wanted && !declined && task && old[q.key] === "yes" && task.status !== "CANCELLED") {
      await db.arrangement.update({ where: { id: task.id }, data: { status: "CANCELLED", changed: task.status !== "NEW" } });
    }
  }
  if (declined) {
    for (const task of guest.arrangements.filter((a) => a.status !== "CANCELLED")) {
      await db.arrangement.update({ where: { id: task.id }, data: { status: "CANCELLED", changed: task.status !== "NEW" } });
    }
  }
}

/** Managers see all. Others see what they were given, and what concerns guests they added. */
function visible(access: Access): Prisma.ArrangementWhereInput {
  const where: Prisma.ArrangementWhereInput = { functionId: access.fn.id, guest: { deletedAt: null } };
  if (access.perms.isManager) return where;
  return { ...where, OR: [{ assigneeId: access.membership.id }, { guest: { addedByMembershipId: access.membership.id } }] };
}

export async function listArrangements(access: Access) {
  const custom = customQuestionsOf(access.fn.customQuestions);
  const rows = await prisma.arrangement.findMany({
    where: visible(access),
    include: {
      assignee: { select: { id: true, displayName: true } },
      guest: { select: { id: true, name: true, phoneRaw: true, phoneE164: true, waRaw: true, waE164: true, isSpecial: true, preferences: true, rsvpStatus: true, rsvpHeadcount: true, expectedHeadcount: true, addedByMembershipId: true } },
    },
    orderBy: [{ createdAt: "asc" }],
    take: 1000,
  });
  return rows.map((a) => {
    const prefs = (a.guest.preferences ?? {}) as Preferences;
    return {
      id: a.id,
      type: a.type,
      label: arrangementLabel(a.type),
      status: a.status,
      changed: a.changed,
      note: a.note ?? "",
      guestNote: a.guestNote ?? "",
      assignee: a.assignee,
      details: describePreferences(prefs, custom, a.type).map((l) => l.value.replace(/^Yes\.? ?/, ""))[0] ?? "",
      guest: {
        id: a.guest.id,
        name: a.guest.name,
        phone: a.guest.phoneRaw,
        phoneE164: a.guest.phoneE164,
        whatsapp: a.guest.waRaw,
        whatsappE164: a.guest.waE164,
        isSpecial: a.guest.isSpecial,
        rsvpStatus: a.guest.rsvpStatus,
        people: a.guest.rsvpHeadcount ?? a.guest.expectedHeadcount,
        canOpen: access.perms.canBrowseAll || a.guest.addedByMembershipId === access.membership.id,
      },
    };
  });
}
export type ArrangementDto = Awaited<ReturnType<typeof listArrangements>>[number];

export async function createArrangement(access: Access, input: unknown) {
  requireManager(access);
  await assertFeature(prisma, access.fn.id, "SPECIAL_CARE");
  const { guestId, type } = arrangementCreateSchema.parse(input);
  if (type !== "OTHER" && !ARRANGE_KEYS.includes(type)) throw errors.invalid("Unknown arrangement.");
  const guest = await prisma.guest.findFirst({ where: { id: guestId, functionId: access.fn.id, deletedAt: null } });
  if (!guest) throw errors.notFound("Guest not found.");
  const existing = await prisma.arrangement.findUnique({ where: { guestId_type: { guestId, type } } });
  if (existing && existing.status !== "CANCELLED") throw errors.invalid(`${guest.name} already has this on the list.`);
  const a = await prisma.arrangement.upsert({
    where: { guestId_type: { guestId, type } },
    update: { status: "NEW", changed: false },
    create: { functionId: access.fn.id, guestId, type },
  });
  return { id: a.id };
}

export async function updateArrangement(access: Access, id: string, input: unknown) {
  await assertFeature(prisma, access.fn.id, "SPECIAL_CARE");
  const data = arrangementUpdateSchema.parse(input);
  const a = await prisma.arrangement.findFirst({ where: { id, ...visible(access) } });
  if (!a) throw errors.notFound("Arrangement not found.");
  if (data.assigneeId !== undefined) {
    requireManager(access);
    if (data.assigneeId) {
      const m = await prisma.membership.count({ where: { id: data.assigneeId, functionId: access.fn.id, status: "APPROVED" } });
      if (!m) throw errors.invalid("Choose someone from this event's team.");
    }
  }
  await prisma.arrangement.update({
    where: { id: a.id },
    // Saving a new status means someone has looked at the change.
    data: { ...data, ...(data.status ? { changed: false } : {}) },
  });
  return { ok: true };
}
