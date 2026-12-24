import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import type { Access } from "../access";
import { errors } from "../http";
import { NOT_INVITED, VIA_LABEL, isInvited, type InviteVia } from "../invite-status";
import { waNumber } from "../phone";
import { queueSchema } from "../validation";
import { cardUrl, findCard } from "./cards";
import { guestWhere, loadGuest } from "./guests";
import { assertCanInvite, messageText, withTokens } from "./invitations";
import { rsvpUrl } from "./rsvp";

// Who is invited so far, and the list that someone works through one guest at a time.

type Progress = { id: string | null; name: string; invited: number; total: number };

/** Counts only the guests this person may see. */
export async function inviteOverview(access: Access) {
  const guests = await prisma.guest.findMany({
    where: { AND: [guestWhere(access, {}), { planStatus: { not: "EXCLUDED" } }] },
    select: {
      inviteStatus: true, invitedVia: true, phoneE164: true, waE164: true,
      category: { select: { id: true, name: true } }, addedBy: { select: { id: true, displayName: true } },
    },
  });
  const via = { WHATSAPP: 0, SMS: 0, CALL: 0, IN_PERSON: 0, OTHER: 0 };
  const categories = new Map<string | null, Progress>();
  const helpers = new Map<string | null, Progress>();
  let invited = 0;
  let noNumber = 0;
  let failed = 0;
  for (const g of guests) {
    const done = isInvited(g.inviteStatus);
    if (done) {
      invited++;
      via[g.invitedVia && g.invitedVia in VIA_LABEL ? (g.invitedVia as InviteVia) : "OTHER"]++;
    } else if (!g.phoneE164 && !g.waE164) noNumber++;
    if (g.inviteStatus === "FAILED") failed++;
    const add = (map: Map<string | null, Progress>, id: string | null, name: string) => {
      const p = map.get(id) ?? { id, name, invited: 0, total: 0 };
      p.total++;
      if (done) p.invited++;
      map.set(id, p);
    };
    add(categories, g.category?.id ?? null, g.category?.name ?? "No category");
    add(helpers, g.addedBy.id, g.addedBy.displayName);
  }
  const sorted = (m: Map<string | null, Progress>) => [...m.values()].sort((a, b) => Number(a.id === null) - Number(b.id === null) || a.name.localeCompare(b.name));
  return {
    total: guests.length, invited, notInvited: guests.length - invited, noNumber, failed, via,
    categories: sorted(categories),
    helpers: access.perms.canBrowseAll ? sorted(helpers) : [],
  };
}
export type InviteOverviewData = Awaited<ReturnType<typeof inviteOverview>>;

/** The guests to go through, each with the finished message. Nothing is sent or marked here. */
export async function inviteQueue(access: Access, input: unknown) {
  assertCanInvite(access);
  const { guestId, categoryId, subFunctionId, via, kind, cardId, attach } = queueSchema.parse(input);
  const card = await findCard(access, cardId);
  const where: Prisma.GuestWhereInput = {
    AND: [
      guestWhere(access, { subFunctionId, categoryId: categoryId === "none" ? undefined : categoryId }),
      { planStatus: { not: "EXCLUDED" } },
      categoryId === "none" ? { categoryId: null } : {},
      guestId ? { id: guestId }
        : kind === "INVITE" ? { inviteStatus: { in: NOT_INVITED } }
        : kind === "REMINDER" ? { rsvpStatus: "PENDING", inviteStatus: { notIn: [...NOT_INVITED, "SENDING"] } }
        : { rsvpStatus: "YES" },
    ],
  };
  const found = await prisma.guest.findMany({ where, include: { category: { select: { name: true } } }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 2000 });
  if (guestId && !found.length) throw errors.notFound("Guest not found.");
  const written = via === "WHATSAPP" || via === "SMS";
  const number = (g: (typeof found)[number]) => (via === "WHATSAPP" ? waNumber(g) : g.phoneE164);
  const reachable = found.filter((g) => via === "IN_PERSON" || number(g));
  // The opt-out was given on WhatsApp, and we respect it for every written message.
  const ready = reachable.filter((g) => !written || !g.waOptOut);
  const guests = written ? await withTokens(ready) : ready;
  return {
    guests: guests.map((g) => ({
      id: g.id,
      name: g.name,
      category: g.category?.name ?? null,
      people: g.rsvpHeadcount ?? g.expectedHeadcount,
      number: via === "IN_PERSON" ? "" : number(g),
      text: written ? messageText(access.fn, g, rsvpUrl(g.rsvpToken!, access.fn.slug), kind, card && !attach ? cardUrl(card) : null) : "",
    })),
    noNumber: found.length - reachable.length,
    optedOut: reachable.length - ready.length,
  };
}
export type InviteQueue = Awaited<ReturnType<typeof inviteQueue>>;

const WHAT: Record<string, string> = { INVITE: "Invited", REMINDER: "Reminded", PASS: "Entry pass sent", UNDO: "Set back to not invited" };
const THROUGH: Record<string, string> = { SHARED: VIA_LABEL.WHATSAPP, WHATSAPP: "WhatsApp Business", SMS: VIA_LABEL.SMS, CALL: VIA_LABEL.CALL, IN_PERSON: VIA_LABEL.IN_PERSON };

/** Who invited this guest, how and when. Newest first. */
export async function inviteHistory(access: Access, guestId: string) {
  const g = await loadGuest(access, guestId);
  const rows = await prisma.guestMessage.findMany({ where: { guestId: g.id, direction: "OUT", kind: { in: Object.keys(WHAT) } }, orderBy: { createdAt: "desc" }, take: 20 });
  const names = new Map((await prisma.membership.findMany({ where: { functionId: access.fn.id, id: { in: rows.flatMap((r) => r.createdByMembershipId ?? []) } }, select: { id: true, displayName: true } })).map((m) => [m.id, m.displayName]));
  return rows.map((r) => ({
    id: r.id,
    text: [r.status === "FAILED" ? "Not delivered" : WHAT[r.kind], THROUGH[r.channel], r.cardName && `card: ${r.cardName}`].filter(Boolean).join(", "),
    by: names.get(r.createdByMembershipId ?? "") ?? null,
    at: r.createdAt.toISOString(),
  }));
}
export type InviteHistory = Awaited<ReturnType<typeof inviteHistory>>;
