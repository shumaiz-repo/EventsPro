import { prisma } from "../db";
import { ApiError, errors } from "../http";
import type { Access } from "../access";
import { assertFeature } from "../entitlements";
import { phoneSearchFragment } from "../phone";
import { checkInSchema } from "../validation";
import { todayIn } from "./rsvp";

// The door: scan a pass or find a name, then count people in.

function requireDoor(access: Access) {
  if (!access.perms.canCheckIn) throw errors.forbidden("Ask the organiser to let you check guests in.");
}

/** Which event a scanned pass belongs to. */
export async function passEvent(token: string) {
  const g = await prisma.guest.findUnique({ where: { passToken: token }, select: { functionId: true, deletedAt: true } });
  return g && !g.deletedAt ? g.functionId : null;
}

/** Door staff see names and numbers of people, never phone numbers or notes. */
export async function doorView(access: Access, opts: { subFunctionId?: string; q?: string; pass?: string }) {
  requireDoor(access);
  await assertFeature(prisma, access.fn.id, "ENTRY_PASS");
  const functionId = access.fn.id;
  const subs = await prisma.subFunction.findMany({ where: { functionId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  const today = todayIn(access.fn.timeZone);
  const part =
    subs.find((s) => s.id === opts.subFunctionId) ??
    subs.find((s) => s.date?.toISOString().slice(0, 10) === today) ??
    subs.find((s) => s.isMain) ??
    subs[0];
  const counted = await prisma.checkIn.aggregate({ where: { functionId, subFunctionId: part.id, undoneAt: null, guest: { deletedAt: null } }, _sum: { count: true } });

  const q = opts.q?.trim() ?? "";
  const frag = phoneSearchFragment(q);
  const found = opts.pass || q.length >= 2
    ? await prisma.guest.findMany({
        where: {
          functionId,
          deletedAt: null,
          ...(opts.pass ? { passToken: opts.pass } : { OR: [{ name: { contains: q, mode: "insensitive" } }, ...(frag.length >= 6 ? [{ phoneMatchKey: { contains: frag } }, { waMatchKey: { contains: frag } }] : [])] }),
        },
        include: { subFunctions: true, checkIns: { where: { subFunctionId: part.id, undoneAt: null }, orderBy: { createdAt: "asc" } } },
        orderBy: { name: "asc" },
        take: 30,
      })
    : [];
  return {
    part: { id: part.id, name: part.name },
    parts: subs.map((s) => ({ id: s.id, name: s.name })),
    inside: counted._sum.count ?? 0,
    guests: found.map((g) => {
      const invite = g.subFunctions.find((s) => s.subFunctionId === part.id);
      return {
        id: g.id,
        name: g.name,
        isSpecial: g.isSpecial,
        expected: g.rsvpHeadcount ?? g.expectedHeadcount,
        inside: g.checkIns.reduce((s, c) => s + c.count, 0),
        lastCheckInId: g.checkIns.at(-1)?.id ?? null,
        warning:
          g.planStatus === "EXCLUDED" ? "Taken off the guest list"
          : !invite ? `Not invited to ${part.name}`
          : invite.rsvp === "NO" ? "Said they are not coming"
          : null,
      };
    }),
  };
}
export type DoorView = Awaited<ReturnType<typeof doorView>>;

export async function checkIn(access: Access, input: unknown) {
  requireDoor(access);
  await assertFeature(prisma, access.fn.id, "ENTRY_PASS");
  const { guestId, subFunctionId, count, force } = checkInSchema.parse(input);
  const functionId = access.fn.id;
  if (!(await prisma.subFunction.count({ where: { id: subFunctionId, functionId } }))) throw errors.invalid("Unknown sub-function.");
  return prisma.$transaction(async (tx) => {
    // Locks the guest, so two doors scanning one pass are counted one after the other.
    await tx.$queryRaw`SELECT "id" FROM "Guest" WHERE "id" = ${guestId} FOR UPDATE`;
    const g = await tx.guest.findFirst({ where: { id: guestId, functionId, deletedAt: null }, include: { checkIns: { where: { subFunctionId, undoneAt: null } } } });
    if (!g) throw errors.notFound("Guest not found.");
    const inside = g.checkIns.reduce((s, c) => s + c.count, 0);
    const expected = g.rsvpHeadcount ?? g.expectedHeadcount;
    if (!force && inside + count > expected) {
      throw new ApiError(409, "OVER_EXPECTED", inside ? `${inside} of ${expected} already went in with this invitation.` : `This invitation is for ${expected}.`);
    }
    const c = await tx.checkIn.create({ data: { functionId, guestId, subFunctionId, count, membershipId: access.membership.id } });
    return { id: c.id, inside: inside + count };
  });
}

export async function undoCheckIn(access: Access, id: string) {
  requireDoor(access);
  const r = await prisma.checkIn.updateMany({ where: { id, functionId: access.fn.id, undoneAt: null }, data: { undoneAt: new Date() } });
  if (!r.count) throw errors.notFound("Check-in not found.");
  return { ok: true };
}
