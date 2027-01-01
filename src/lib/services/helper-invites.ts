import { createHash, randomBytes, randomInt } from "node:crypto";
import type { HelperInvite, HelperSignIn } from "@prisma/client";
import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { requireManager, type Access } from "../access";
import { assertCanApproveMember, canApproveAnotherMember, getEntitlement } from "../entitlements";
import { siteUrl } from "../address";
import { normalizePhone } from "../phone";
import { helperCreateSchema, helperUpdateSchema } from "../validation";

// Helpers without email. The organiser or a function manager enters a name and mobile number and shares the
// personal link. The helper sends one WhatsApp message to the event's sender, and Meta tells us which number
// it came from. Nobody can start this without such an invitation.

const MINUTE = 60_000;
export const HELPER_COOKIE = "ep_helper";
export const HELPER_LIMITS = { codeMinutes: 15, triesAnHour: 10, linkHours: 24 };

const hash = (key: string) => createHash("sha256").update(key).digest("hex");
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // none that look alike
const LINK = "LINK-"; // marks the sign-in behind the button in our answer, which nobody has to type
const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");

/** The digits of the event's WhatsApp sender, or null when it has none it may use. */
async function senderNumber(functionId: string): Promise<string | null> {
  const [ent, c] = await Promise.all([getEntitlement(prisma, functionId), prisma.whatsAppConnection.findUnique({ where: { functionId }, select: { displayNumber: true } })]);
  const digits = c?.displayNumber?.replace(/\D/g, "");
  return digits && ent.features.has("WHATSAPP_SENDER") ? digits : null;
}

// ---------- For the organiser and function managers ----------

const helperUrl = (token: string) => `${siteUrl()}/helper/${token}`;

export async function listHelpers(access: Access) {
  requireManager(access);
  const functionId = access.fn.id;
  const [rows, sender] = await Promise.all([
    prisma.helperInvite.findMany({
      where: { functionId },
      include: { user: { select: { memberships: { where: { functionId }, select: { status: true, role: true, _count: { select: { guestsAdded: { where: { deletedAt: null } } } } } } } } },
      orderBy: { createdAt: "desc" },
    }),
    senderNumber(functionId),
  ]);
  return {
    ready: !!sender,
    isOrganiser: access.perms.canManageSettings,
    defaultCountryCode: access.fn.defaultCountryCode,
    helpers: rows.map((h) => {
      const m = h.user?.memberships[0];
      const url = helperUrl(h.token);
      const text = `Hello ${h.name}, please help with the guest list for ${access.fn.name}. Open your personal link and tap "Continue with WhatsApp":\n${url}`;
      return {
        id: h.id,
        name: h.name,
        phone: h.phoneE164,
        url,
        shareUrl: `https://wa.me/${h.phoneE164.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`,
        state: h.revokedAt || m?.status === "BLOCKED" ? ("REMOVED" as const) : !m ? ("INVITED" as const) : m.status === "PENDING" ? ("PENDING" as const) : ("JOINED" as const),
        guestsAdded: m?._count.guestsAdded ?? 0,
        canChange: access.perms.canManageSettings || (m ? m.role === "CONTRIBUTOR" && m.status !== "BLOCKED" : true),
      };
    }),
  };
}
export type HelpersDto = Awaited<ReturnType<typeof listHelpers>>;

export async function createHelper(access: Access, input: unknown) {
  requireManager(access);
  const data = helperCreateSchema.parse(input);
  const phone = normalizePhone(data.phone, access.fn.defaultCountryCode);
  if (!phone.valid) throw errors.invalid("Check the mobile number.");
  if (!(await senderNumber(access.fn.id))) throw errors.invalid("Connect a WhatsApp sender to this event first.");
  await assertCanApproveMember(prisma, access.fn.id);
  try {
    const { id } = await prisma.helperInvite.create({
      data: { functionId: access.fn.id, token: randomBytes(24).toString("base64url"), name: data.name, phoneE164: phone.e164, createdByMembershipId: access.membership.id },
    });
    return { id };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw new ApiError(409, "HELPER_EXISTS", "This number is already on the helper list.");
    throw e;
  }
}

/** Removing stops the link and closes the event for them at once. The guests they added stay. */
export async function setHelperRemoved(access: Access, id: string, input: unknown) {
  requireManager(access);
  const { removed } = helperUpdateSchema.parse(input);
  const functionId = access.fn.id;
  const h = await prisma.helperInvite.findFirst({ where: { id, functionId } });
  if (!h) throw errors.notFound("Helper not found.");
  await prisma.$transaction(async (tx) => {
    const m = h.userId ? await tx.membership.findUnique({ where: { functionId_userId: { functionId, userId: h.userId } } }) : null;
    if (m && !access.perms.canManageSettings) {
      if (m.role !== "CONTRIBUTOR") throw errors.forbidden("Only the organiser can change a function manager.");
      if (!removed && m.status === "BLOCKED") throw errors.forbidden("Only the organiser can let a removed helper back in.");
    }
    if (!removed && m?.status === "BLOCKED") await assertCanApproveMember(tx, functionId);
    await tx.helperInvite.update({ where: { id }, data: { revokedAt: removed ? new Date() : null } });
    if (removed) await tx.helperSignIn.deleteMany({ where: { inviteId: id } });
    if (m && (removed || m.status === "BLOCKED")) await tx.membership.update({ where: { id: m.id }, data: { status: removed ? "BLOCKED" : "APPROVED" } });
  });
  return { ok: true };
}

// ---------- For the helper ----------

export type HelperTry = "WAITING" | "WRONG_NUMBER" | "VERIFIED" | "EXPIRED";

function stateOf(s: HelperSignIn, now = new Date()): HelperTry {
  if (s.usedAt || s.expiresAt <= now) return "EXPIRED";
  if (s.verifiedAt) return "VERIFIED";
  return s.wrongNumberAt ? "WRONG_NUMBER" : "WAITING";
}

/** The invitation, unless it was removed or its helper was blocked. */
async function openInvite(token: string) {
  const h = await prisma.helperInvite.findUnique({ where: { token }, include: { function: { select: { name: true } } } });
  if (!h || h.revokedAt) return null;
  if (h.userId && (await prisma.membership.count({ where: { functionId: h.functionId, userId: h.userId, status: "BLOCKED" } }))) return null;
  return h;
}

export const helperFunctionId = async (token: string) => (await openInvite(token))?.functionId ?? null;

const chatUrl = (sender: string, h: HelperInvite & { function: { name: string } }, code: string) =>
  `https://wa.me/${sender}?text=${encodeURIComponent(`Hello, this is ${h.name}. I want to open the guest list for ${h.function.name}.\nMy code: EP-${code}`)}`;

export async function getHelperPage(token: string, key: string | undefined, linkKey?: string) {
  const h = await openInvite(token);
  if (!h) return null;
  const sender = await senderNumber(h.functionId);
  // Opening WhatsApp can close the page, so a try that already started goes on.
  const started = key && sender ? await prisma.helperSignIn.findFirst({ where: { keyHash: hash(key), inviteId: h.id } }) : null;
  const state = started && stateOf(started);
  const link = linkKey ? await prisma.helperSignIn.findFirst({ where: { keyHash: hash(linkKey), inviteId: h.id } }) : null;
  return {
    functionId: h.functionId,
    userId: h.userId,
    name: h.name,
    eventName: h.function.name,
    phoneEnding: h.phoneE164.slice(-4),
    ready: !!sender,
    linkWorks: !!link && stateOf(link) === "VERIFIED",
    started: started && sender && state && state !== "EXPIRED" ? { state, url: chatUrl(sender, h, started.code) } : null,
  };
}

export async function startHelperSignIn(token: string): Promise<{ url: string; key: string }> {
  const h = await openInvite(token);
  if (!h) throw errors.notFound("This invitation no longer works. Ask for a new one.");
  const sender = await senderNumber(h.functionId);
  if (!sender) throw errors.invalid("WhatsApp is not connected for this event. Please tell the organiser.");
  const now = Date.now();
  await prisma.helperSignIn.deleteMany({ where: { inviteId: h.id, createdAt: { lt: new Date(now - 60 * MINUTE) }, expiresAt: { lt: new Date(now) } } });
  if ((await prisma.helperSignIn.count({ where: { inviteId: h.id, createdAt: { gte: new Date(now - 60 * MINUTE) }, NOT: { code: { startsWith: LINK } } } })) >= HELPER_LIMITS.triesAnHour) throw new ApiError(429, "TOO_MANY", "Too many tries. Please wait an hour and try again.");
  const key = randomBytes(32).toString("base64url");
  const code = newCode();
  await prisma.helperSignIn.create({ data: { inviteId: h.id, code, keyHash: hash(key), expiresAt: new Date(now + HELPER_LIMITS.codeMinutes * MINUTE) } });
  return { url: chatUrl(sender, h, code), key };
}

/** What the waiting page asks every few seconds. */
export async function helperTryState(token: string, key: string | undefined): Promise<HelperTry> {
  const s = key ? await prisma.helperSignIn.findFirst({ where: { keyHash: hash(key), invite: { token } } }) : null;
  return s ? stateOf(s) : "EXPIRED";
}

export interface HelperReply { functionId: string; body: string; button?: { text: string; url: string } }

/**
 * Called for each text Meta passes on. `events` are the events that this sender belongs to.
 * Null when the text was not a helper's code. Otherwise it is not a guest's message, and `reply` is the
 * answer they are waiting for, given once.
 */
export async function helperWrote(events: string[], from: string, text: string): Promise<{ reply?: HelperReply } | null> {
  const code = /\bEP-([A-Z0-9]{8})\b/i.exec(text)?.[1]?.toUpperCase();
  if (!code) return null;
  const s = await prisma.helperSignIn.findUnique({ where: { code }, include: { invite: { include: { function: { select: { name: true } } } } } });
  if (!s || !events.includes(s.invite.functionId)) return null;
  const now = new Date();
  if (stateOf(s, now) === "EXPIRED" || s.verifiedAt || s.invite.revokedAt) return {};
  const right = from === s.invite.phoneE164;
  const { count } = await prisma.helperSignIn.updateMany({
    // Meta can send the same message twice, and only the first one gets an answer.
    where: { id: s.id, verifiedAt: null, ...(right ? {} : { wrongNumberAt: null }) },
    // From here they get the full time again to come back to the page.
    data: right ? { verifiedAt: now, expiresAt: new Date(now.getTime() + HELPER_LIMITS.codeMinutes * MINUTE) } : { wrongNumberAt: now },
  });
  if (!count) return {};
  const { functionId, name, phoneE164, token } = s.invite;
  // Phones often open the button in another browser than the one they started in, which knows nothing of this try.
  // The answer goes only to the confirmed number, so its button may sign them in by itself, once.
  const linkKey = randomBytes(32).toString("base64url");
  if (right) {
    await prisma.helperSignIn.create({
      data: { inviteId: s.inviteId, code: LINK + newCode(), keyHash: hash(linkKey), verifiedAt: now, expiresAt: new Date(now.getTime() + HELPER_LIMITS.linkHours * 60 * MINUTE) },
    });
  }
  return {
    reply: right
      ? { functionId, body: `Thank you ${name}, your number is confirmed. ✅\n\nTap the button below to add guests for ${s.invite.function.name}.`, button: { text: "Open guest list", url: `${helperUrl(token)}?key=${linkKey}` } }
      : { functionId, body: `This is not the invited number. Please send the message from the WhatsApp number ending in ${phoneE164.slice(-4)}, or ask the person who invited you to add this number.` },
  };
}

/** Turns a confirmed try into the helper's account, once. The first time it also adds them to the event. */
export async function userFromHelperKey(value: unknown) {
  if (typeof value !== "string" || !value) return null;
  const s = await prisma.helperSignIn.findUnique({ where: { keyHash: hash(value) } });
  if (!s || stateOf(s) !== "VERIFIED") return null;
  return prisma.$transaction(async (tx) => {
    // Locked, so two phones at the same moment cannot make two accounts.
    await tx.$queryRaw`SELECT 1 AS ok FROM "HelperInvite" WHERE id = ${s.inviteId} FOR UPDATE`;
    const h = await tx.helperInvite.findUnique({ where: { id: s.inviteId }, include: { user: true } });
    if (!h || h.revokedAt) return null;
    const { count } = await tx.helperSignIn.updateMany({ where: { id: s.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!count) return null;
    if (h.user) {
      const m = await tx.membership.findUnique({ where: { functionId_userId: { functionId: h.functionId, userId: h.user.id } } });
      return !m || m.status === "BLOCKED" ? null : h.user;
    }
    const user = await tx.user.create({ data: { name: h.name } });
    await tx.helperInvite.update({ where: { id: h.id }, data: { userId: user.id } });
    const approved = await canApproveAnotherMember(tx, h.functionId);
    await tx.membership.create({
      data: {
        functionId: h.functionId, userId: user.id, role: "CONTRIBUTOR", status: approved ? "APPROVED" : "PENDING", displayName: h.name,
        ...(approved ? { approvedAt: new Date(), approvedById: h.createdByMembershipId } : {}),
      },
    });
    return user;
  });
}
