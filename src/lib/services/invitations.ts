import type { EventFunction, Guest, InviteStatus, Prisma, RsvpStatus } from "@prisma/client";
import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { requireManager, type Access } from "../access";
import { assertFeature } from "../entitlements";
import { CAN_UNDO, NOT_INVITED } from "../invite-status";
import { waNumber } from "../phone";
import { markInvitedSchema, markSharedSchema, replySchema, sendSchema, type MessageKind } from "../validation";
import { guestWhere } from "./guests";
import { cardUrl, findCard } from "./cards";
import { newToken, rsvpUrl } from "./rsvp";
import { WhatsAppError, openConnection, sendTemplate, sendText } from "./whatsapp";

// Sending invitations: from the helper's own WhatsApp (a prepared message they send themselves),
// or from the event's connected WhatsApp sender.

export const INVITE_PAGE_SIZE = 50;

export const niceDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const DEFAULT_TEXT: Record<MessageKind, string> = {
  INVITE: "Hello {name},\n\nYou are invited to {event} on {date} at {venue}.\n\nPlease open your invitation and let us know if you can come:\n{link}\n\n{host}",
  REMINDER: "Hello {name},\n\nWe have not heard from you yet about {event} on {date}. Please let us know if you can come:\n{link}\n\n{host}",
  PASS: "Hello {name},\n\nWe look forward to seeing you at {event} on {date}. Your entry pass is here. Please show it at the entrance:\n{link}\n\n{host}",
};
export const DEFAULT_INVITE_TEXT = DEFAULT_TEXT.INVITE;

const REMINDER_NO_LINK = "Hello {name},\n\nWe have not heard from you yet about {event} on {date}. Please let us know if you can come.\n\n{host}";

/** Takes out the whole paragraph around a link that is not sent, so no "open it here:" is left hanging. */
function without(text: string, mark: string): string {
  const parts = text.split(/\n[ \t]*\n/);
  const rest = parts.filter((p) => !p.includes(mark));
  return rest.length ? rest.join("\n\n") : text.replaceAll(mark, "").trim();
}

export function messageText(fn: EventFunction, guest: { name: string }, link: string, kind: MessageKind, card: string | null = null): string {
  let text = ((kind === "INVITE" && fn.inviteText) || DEFAULT_TEXT[kind]).replace(/\r\n/g, "\n");
  if (kind === "PASS" || fn.inviteGuestLink) {
    if (!text.includes("{link}")) text += "\n\n{link}";
  } else text = kind === "REMINDER" ? REMINDER_NO_LINK : without(text, "{link}");
  if (!card) text = without(text, "{card}");
  else if (!text.includes("{card}")) {
    // Before the signature when there is one.
    const signed = /\n\n\{host\}\s*$/;
    text = signed.test(text) ? text.replace(signed, "\n\nInvitation card:\n{card}\n\n{host}") : `${text}\n\nInvitation card:\n{card}`;
  }
  const values: Record<string, string> = {
    name: guest.name, event: fn.name, date: niceDate(fn.eventDate), venue: `${fn.venueName}, ${fn.venueCity}`, host: fn.hostName, link, card: card ?? "",
  };
  return text.replace(/\{(name|event|date|venue|host|link|card)\}/g, (_, k: string) => values[k]);
}

/** Invitations open once the organiser has finalised the list, so nobody is invited by mistake. */
export function assertCanInvite(access: Access) {
  if (!access.fn.isListFinalized) throw new ApiError(403, "LIST_NOT_FINAL", "Invitations open when the organiser finalizes the guest list.");
  if (access.fn.eventStatus === "CANCELLED") throw new ApiError(403, "EVENT_CANCELLED", "This event is cancelled.");
}

export interface InviteFilters {
  q?: string;
  show: "NOT_INVITED" | "NO_REPLY" | "YES" | "NO" | "MAYBE" | "ALL";
  page: number;
}
export function inviteFiltersFrom(sp: Record<string, string | string[] | undefined>): InviteFilters {
  const get = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : (sp[k] as string | undefined))?.trim() || undefined;
  const show = get("show") as InviteFilters["show"];
  return { q: get("q"), show: ["NOT_INVITED", "NO_REPLY", "YES", "NO", "MAYBE", "ALL"].includes(show) ? show : "ALL", page: Math.max(1, Math.floor(Number(get("page"))) || 1) };
}

export async function listInvitations(access: Access, f: InviteFilters) {
  assertCanInvite(access);
  const where: Prisma.GuestWhereInput = {
    AND: [guestWhere(access, { q: f.q }), { planStatus: { not: "EXCLUDED" } }],
    ...(f.show === "NOT_INVITED" ? { inviteStatus: { in: NOT_INVITED } } : {}),
    ...(f.show === "NO_REPLY" ? { rsvpStatus: "PENDING" as RsvpStatus, inviteStatus: { notIn: NOT_INVITED } } : {}),
    ...(f.show === "YES" || f.show === "NO" || f.show === "MAYBE" ? { rsvpStatus: f.show } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.guest.count({ where }),
    prisma.guest.findMany({ where, orderBy: [{ name: "asc" }, { id: "asc" }], skip: (f.page - 1) * INVITE_PAGE_SIZE, take: INVITE_PAGE_SIZE }),
  ]);
  const guests = await withTokens(rows);
  return {
    total,
    pages: Math.max(1, Math.ceil(total / INVITE_PAGE_SIZE)),
    guests: guests.map((g) => {
      const link = rsvpUrl(g.rsvpToken!, access.fn.slug);
      const kind: MessageKind =
        g.rsvpStatus === "YES" && access.fn.passEnabled ? "PASS"
        // Someone invited by phone can still be sent the invitation itself.
        : g.rsvpStatus === "PENDING" && ![...NOT_INVITED, "MANUAL"].includes(g.inviteStatus) ? "REMINDER"
        : "INVITE";
      return {
        id: g.id,
        name: g.name,
        isSpecial: g.isSpecial,
        verified: g.planStatus === "VERIFIED",
        inviteStatus: g.inviteStatus,
        invitedVia: g.invitedVia,
        rsvpStatus: g.rsvpStatus,
        people: g.rsvpHeadcount ?? g.expectedHeadcount,
        optedOut: g.waOptOut,
        link,
        kind,
        hasNumber: !!(g.phoneE164 || waNumber(g)),
      };
    }),
  };
}
export type InviteRow = Awaited<ReturnType<typeof listInvitations>>["guests"][number];

/** Gives each guest their own secret link the first time it is needed. */
export async function withTokens<T extends Guest>(guests: T[]): Promise<T[]> {
  const missing = guests.filter((g) => !g.rsvpToken);
  if (!missing.length) return guests;
  for (let i = 0; i < missing.length; i += 10) {
    await Promise.all(missing.slice(i, i + 10).map((g) => prisma.guest.updateMany({ where: { id: g.id, rsvpToken: null }, data: { rsvpToken: newToken() } })));
  }
  const saved = new Map((await prisma.guest.findMany({ where: { id: { in: missing.map((g) => g.id) } }, select: { id: true, rsvpToken: true } })).map((g) => [g.id, g.rsvpToken]));
  return guests.map((g) => (saved.has(g.id) ? { ...g, rsvpToken: saved.get(g.id)! } : g));
}

/**
 * For guests who are called or visited. Works before the list is final, because people start phoning early.
 * Undo also covers messages someone sent from their own phone.
 */
export async function markInvited(access: Access, input: unknown) {
  const { guestIds, invited, via } = markInvitedSchema.parse(input);
  const found = await prisma.guest.findMany({
    where: {
      AND: [
        guestWhere(access, {}),
        { id: { in: guestIds } },
        invited ? { planStatus: { not: "EXCLUDED" }, inviteStatus: { in: NOT_INVITED } } : { inviteStatus: { in: CAN_UNDO } },
      ],
    },
    select: { id: true },
  });
  const ids = found.map((g) => g.id);
  const updated = await prisma.$transaction(async (tx) => {
    // Checked again here, so two people marking at once are not both counted.
    const changed = await tx.guest.updateManyAndReturn({
      where: { id: { in: ids }, inviteStatus: { in: invited ? NOT_INVITED : CAN_UNDO } },
      data: invited ? { inviteStatus: "MANUAL", invitedVia: via ?? null, invitedAt: new Date() } : { inviteStatus: "NOT_STARTED", invitedVia: null, invitedAt: null },
      select: { id: true },
    });
    await tx.guestMessage.createMany({
      data: changed.map((g) => ({
        functionId: access.fn.id, guestId: g.id, direction: "OUT" as const, kind: invited ? "INVITE" : "UNDO",
        channel: !invited || !via ? "OTHER" : via === "WHATSAPP" ? "SHARED" : via, body: "", createdByMembershipId: access.membership.id,
      })),
    });
    return changed.length;
  });
  return { updated };
}

/** Someone says they sent the prepared message from their own phone, or called or visited the guest. */
export async function markShared(access: Access, input: unknown) {
  assertCanInvite(access);
  const { guestId, kind, via, cardId, attach } = markSharedSchema.parse(input);
  const card = await findCard(access, cardId);
  const written = via === "WHATSAPP" || via === "SMS";
  const g = await prisma.guest.findFirst({ where: { AND: [guestWhere(access, {}), { id: guestId }] } });
  if (!g || (written && !g.rsvpToken)) throw errors.notFound("Guest not found.");
  await prisma.$transaction([
    prisma.guestMessage.create({
      data: {
        functionId: g.functionId, guestId: g.id, direction: "OUT", kind, channel: via === "WHATSAPP" ? "SHARED" : via, cardName: card?.name,
        body: written ? messageText(access.fn, g, rsvpUrl(g.rsvpToken!, access.fn.slug), kind, card && !attach ? cardUrl(card) : null) : "", createdByMembershipId: access.membership.id,
      },
    }),
    // A confirmed delivery from the connected sender says more than "shared", so it stays.
    prisma.guest.updateMany({ where: { id: g.id, inviteStatus: { in: [...NOT_INVITED, ...CAN_UNDO] } }, data: { inviteStatus: written ? "SHARED" : "MANUAL", invitedVia: via, invitedAt: new Date() } }),
  ]);
  return { ok: true };
}

type SendResult = { guestId: string; name: string; result: "SENT" | "SKIPPED" | "FAILED"; reason?: string };

/** Sends to up to 25 guests from the connected sender. The screen calls this again for the next ones. */
export async function sendFromSender(access: Access, input: unknown): Promise<{ results: SendResult[] }> {
  requireManager(access);
  assertCanInvite(access);
  const { guestIds, kind, again } = sendSchema.parse(input);
  await assertFeature(prisma, access.fn.id, "WHATSAPP_SENDER");
  const conn = await openConnection(access.fn.id);
  if (!conn) throw errors.invalid("Connect a WhatsApp sender in Settings first.");
  const guests = await withTokens(await prisma.guest.findMany({ where: { functionId: access.fn.id, deletedAt: null, planStatus: { not: "EXCLUDED" }, id: { in: guestIds } } }));

  const one = async (g: Guest): Promise<SendResult> => {
    const base = { guestId: g.id, name: g.name };
    const skip = (reason: string): SendResult => ({ ...base, result: "SKIPPED", reason });
    if (!waNumber(g)) return skip("No phone number");
    if (g.waOptOut) return skip("Asked not to get messages");
    if (kind === "REMINDER" && g.rsvpStatus !== "PENDING" && g.rsvpStatus !== "MAYBE") return skip("Already replied");
    if (kind === "PASS" && (g.rsvpStatus !== "YES" || !access.fn.passEnabled)) return skip("Has not confirmed, or entry passes are off");
    if (kind === "INVITE") {
      // Only one request can claim a guest, so a double tap never invites twice.
      const stale = new Date(Date.now() - 10 * 60_000);
      const free: InviteStatus[] = again ? [...NOT_INVITED, "MANUAL", "SHARED", "SENT", "DELIVERED", "READ"] : NOT_INVITED;
      const claim = await prisma.guest.updateMany({
        where: { id: g.id, OR: [{ inviteStatus: { in: free } }, { inviteStatus: "SENDING", updatedAt: { lt: stale } }] },
        data: { inviteStatus: "SENDING" },
      });
      if (!claim.count) return skip("Already invited");
    } else if (!again) {
      const recent = await prisma.guestMessage.count({ where: { guestId: g.id, kind, channel: "WHATSAPP", status: { not: "FAILED" }, createdAt: { gt: new Date(Date.now() - 12 * 3_600_000) } } });
      if (recent) return skip("Already sent today");
    }
    const link = rsvpUrl(g.rsvpToken!, access.fn.slug);
    const data = { functionId: g.functionId, guestId: g.id, direction: "OUT" as const, kind, channel: "WHATSAPP", body: messageText(access.fn, g, link, kind), createdByMembershipId: access.membership.id };
    try {
      const waMessageId = await sendTemplate(conn, kind, waNumber(g), {
        name: g.name, event: access.fn.name, date: niceDate(access.fn.eventDate), venue: `${access.fn.venueName}, ${access.fn.venueCity}`, token: g.rsvpToken!,
      });
      await prisma.guestMessage.create({ data: { ...data, waMessageId, status: "SENT" } });
      if (kind === "INVITE") await prisma.guest.update({ where: { id: g.id }, data: { inviteStatus: "SENT", invitedVia: "WHATSAPP", invitedAt: new Date() } });
      return { ...base, result: "SENT" };
    } catch (e) {
      const reason = e instanceof WhatsAppError ? e.message : "Something went wrong.";
      if (!(e instanceof WhatsAppError)) console.error(e);
      await prisma.guestMessage.create({ data: { ...data, status: "FAILED", error: reason } });
      if (kind === "INVITE") await prisma.guest.update({ where: { id: g.id }, data: { inviteStatus: g.inviteStatus === "MANUAL" ? "MANUAL" : "FAILED" } });
      return { ...base, result: "FAILED", reason };
    }
  };

  const results: SendResult[] = [];
  for (let i = 0; i < guests.length; i += 5) results.push(...(await Promise.all(guests.slice(i, i + 5).map(one))));
  return { results };
}

// ---------- Messages ----------

const DAY = 86_400_000;

export async function listMessages(access: Access) {
  requireManager(access);
  const rows = await prisma.guestMessage.findMany({
    where: { functionId: access.fn.id, guest: { deletedAt: null }, direction: "IN" },
    include: { guest: { select: { id: true, name: true, phoneE164: true, waE164: true, rsvpStatus: true, isSpecial: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });
  return rows.map((m) => ({
    id: m.id,
    guest: { id: m.guest.id, name: m.guest.name, digits: waNumber(m.guest).replace(/\D/g, ""), rsvpStatus: m.guest.rsvpStatus, isSpecial: m.guest.isSpecial },
    body: m.body,
    channel: m.channel,
    unread: !m.readAt,
    at: m.createdAt.toISOString(),
    /** WhatsApp only lets a business write freely for 24 hours after the guest's last message. */
    canReply: m.channel === "WHATSAPP" && Date.now() - m.createdAt.getTime() < DAY,
  }));
}
export type InboxRow = Awaited<ReturnType<typeof listMessages>>[number];

export const countUnread = (access: Access) =>
  access.perms.isManager ? prisma.guestMessage.count({ where: { functionId: access.fn.id, direction: "IN", readAt: null, guest: { deletedAt: null } } }) : Promise.resolve(0);

export async function markRead(access: Access) {
  requireManager(access);
  await prisma.guestMessage.updateMany({ where: { functionId: access.fn.id, direction: "IN", readAt: null }, data: { readAt: new Date() } });
  return { ok: true };
}

export async function replyToGuest(access: Access, input: unknown) {
  requireManager(access);
  await assertFeature(prisma, access.fn.id, "WHATSAPP_SENDER");
  const { guestId, text } = replySchema.parse(input);
  const g = await prisma.guest.findFirst({ where: { id: guestId, functionId: access.fn.id, deletedAt: null } });
  if (!g) throw errors.notFound("Guest not found.");
  const last = await prisma.guestMessage.findFirst({ where: { guestId, direction: "IN", channel: "WHATSAPP" }, orderBy: { createdAt: "desc" } });
  if (!last || Date.now() - last.createdAt.getTime() >= DAY) throw errors.invalid("WhatsApp only allows replies within 24 hours of the guest's last message.");
  const conn = await openConnection(access.fn.id);
  if (!conn) throw errors.invalid("Connect a WhatsApp sender in Settings first.");
  try {
    const waMessageId = await sendText(conn, waNumber(g), text);
    await prisma.guestMessage.create({
      data: { functionId: g.functionId, guestId, direction: "OUT", kind: "REPLY", channel: "WHATSAPP", body: text, waMessageId, status: "SENT", createdByMembershipId: access.membership.id },
    });
  } catch (e) {
    if (e instanceof WhatsAppError) throw errors.invalid(e.message);
    throw e;
  }
  return { ok: true };
}
