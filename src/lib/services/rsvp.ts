import { randomBytes } from "node:crypto";
import type { EventFunction, Guest, Prisma, RsvpStatus } from "@prisma/client";
import { guestBase, siteUrl } from "../address";
import { prisma } from "../db";
import { ApiError, errors } from "../http";
import type { Access } from "../access";
import { getEntitlement, type Entitlement } from "../entitlements";
import { QUESTIONS, cleanPreferences, customKey, customQuestionsOf, type Preferences } from "../preferences";
import { guestMessageSchema, rsvpSchema } from "../validation";
import { syncArrangements } from "./care";
import { canEditGuest, computeHeadcount, loadGuest } from "./guests";

// The guest's own invitation page. The link holds a secret token, so nobody signs in.

const MAX_MESSAGES_PER_DAY = 20;

export const rsvpUrl = (token: string, slug: string | null) => `${guestBase(slug)}/rsvp/${token}`;
/** On the main address, because the door team is signed in there. */
export const passUrl = (token: string) => `${siteUrl()}/check-in/${token}`;
export const newToken = () => randomBytes(24).toString("base64url");

const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
/** Today's date where the event takes place. */
export const todayIn = (timeZone: string, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const guestForReply = {
  function: true,
  subFunctions: { include: { subFunction: true } },
  arrangements: true,
} satisfies Prisma.GuestInclude;
type ReplyGuest = Prisma.GuestGetPayload<{ include: typeof guestForReply }>;

async function byToken(token: string): Promise<ReplyGuest | null> {
  const g = await prisma.guest.findUnique({ where: { rsvpToken: token }, include: guestForReply });
  return !g || g.deletedAt || g.planStatus === "EXCLUDED" ? null : g;
}

export type ReplyState = "OPEN" | "OFF" | "CLOSED" | "PAST" | "CANCELLED";

export function replyState(fn: EventFunction, ent: Entitlement, lastDay: string | null, now = new Date()): ReplyState {
  if (fn.eventStatus === "CANCELLED") return "CANCELLED";
  if (!fn.rsvpEnabled || !ent.features.has("RSVP")) return "OFF";
  // A postponed event has old dates, so they do not close anything.
  if (fn.eventStatus === "POSTPONED") return "OPEN";
  const today = todayIn(fn.timeZone, now);
  if ((lastDay ?? day(fn.eventDate)!) < today) return "PAST";
  if (fn.rsvpDeadline && day(fn.rsvpDeadline)! < today) return "CLOSED";
  return "OPEN";
}

function lastDayOf(g: ReplyGuest): string {
  return [day(g.function.eventDate)!, ...g.subFunctions.map((s) => day(s.subFunction.date) ?? "")].sort().at(-1)!;
}

/** What this guest is asked: the event's questions, more for special guests, and any extra for this guest. */
export function askedKeys(fn: EventFunction, ent: Entitlement, g: Pick<Guest, "isSpecial" | "askExtra">): string[] {
  const keys = new Set<string>();
  if (ent.features.has("PREFERENCES")) [...fn.askAll, ...g.askExtra].forEach((k) => keys.add(k));
  if (g.isSpecial && ent.features.has("SPECIAL_CARE")) fn.askSpecial.forEach((k) => keys.add(k));
  return QUESTIONS.map((q) => q.key).filter((k) => keys.has(k));
}
const askedCustom = (fn: EventFunction, ent: Entitlement) => (ent.features.has("CUSTOM_QUESTIONS") ? customQuestionsOf(fn.customQuestions) : []);

/** Everything the page shows. Only this guest's own details, and nothing the team wrote privately. */
export async function getInvitation(token: string) {
  const g = await byToken(token);
  if (!g) return null;
  const fn = g.function;
  const ent = await getEntitlement(prisma, fn.id);
  const keys = askedKeys(fn, ent, g);
  const custom = askedCustom(fn, ent);
  const prefs = (g.preferences ?? {}) as Preferences;
  const shown = new Set([...keys.flatMap((k) => [k, ...(QUESTIONS.find((q) => q.key === k)?.details ?? []).map((d) => d.key)]), ...custom.map((c) => customKey(c.id))]);
  const showPass = fn.passEnabled && ent.features.has("ENTRY_PASS") && g.rsvpStatus === "YES" && fn.eventStatus === "ACTIVE";
  let passToken = g.passToken;
  if (showPass && !passToken) {
    // Two open pages must end up with the same pass.
    await prisma.guest.updateMany({ where: { id: g.id, passToken: null }, data: { passToken: newToken() } });
    passToken = (await prisma.guest.findUniqueOrThrow({ where: { id: g.id } })).passToken;
  }
  return {
    state: replyState(fn, ent, lastDayOf(g)),
    event: {
      name: fn.name,
      hostName: fn.hostName,
      hostPhone: fn.hostPhone,
      date: day(fn.eventDate)!,
      venueName: fn.venueName,
      venueCity: fn.venueCity,
      status: fn.eventStatus,
      statusNote: fn.statusNote,
      deadline: day(fn.rsvpDeadline),
      kidsAgeLimit: fn.kidsAgeLimit,
    },
    guest: {
      name: g.name,
      invitedFor: fn.rsvpLimitToInvited ? g.expectedHeadcount : null,
      status: g.rsvpStatus,
      headcount: g.rsvpHeadcount,
      gents: g.rsvpGents,
      ladies: g.rsvpLadies,
      kids: g.rsvpKids,
      preferences: Object.fromEntries(Object.entries(prefs).filter(([k]) => shown.has(k))) as Preferences,
    },
    parts: g.subFunctions
      .map((s) => ({
        id: s.subFunctionId,
        name: s.subFunction.name,
        // Only the main part may borrow the event's date and hall. For the others that would be a wrong guess.
        date: day(s.subFunction.date) ?? (s.subFunction.isMain ? day(fn.eventDate) : null),
        startTime: s.subFunction.startTime,
        venue: [s.subFunction.venueName || (s.subFunction.isMain ? fn.venueName : null), s.subFunction.venueAddress || (s.subFunction.isMain ? fn.venueCity : null)].filter(Boolean).join(", "),
        mapUrl: s.subFunction.mapUrl,
        answer: s.rsvp,
        order: s.subFunction.sortOrder,
      }))
      .sort((a, b) => a.order - b.order),
    questions: keys,
    custom,
    arrangements: g.arrangements.filter((a) => a.guestNote && a.status !== "CANCELLED").map((a) => ({ type: a.type, text: a.guestNote! })),
    canMessage: fn.guestMessages && ent.features.has("MESSAGES"),
    passUrl: showPass && passToken ? passUrl(passToken) : null,
  };
}
export type Invitation = NonNullable<Awaited<ReturnType<typeof getInvitation>>>;

function overall(answers: RsvpStatus[]): RsvpStatus {
  if (answers.includes("YES")) return "YES";
  if (answers.includes("PENDING")) return "PENDING";
  if (answers.includes("MAYBE")) return "MAYBE";
  return "NO";
}

type Counts = { headcount: number | null; gents: number | null; ladies: number | null; kids: number | null };
const NO_COUNTS: Counts = { headcount: null, gents: null, ladies: null, kids: null };

/** The one place an answer is saved, whether it came from the page, WhatsApp or the organiser. */
async function saveAnswer(g: ReplyGuest, answers: Record<string, RsvpStatus>, counts: Counts | undefined, preferences: Preferences | undefined, via: "WEB" | "WHATSAPP" | "ORGANISER") {
  const old = (g.preferences ?? {}) as Preferences;
  const status = overall(g.subFunctions.map((s) => answers[s.subFunctionId] ?? s.rsvp));
  const c = status === "YES" || status === "MAYBE" ? counts : NO_COUNTS;
  await prisma.$transaction(async (tx) => {
    for (const s of g.subFunctions) {
      const a = answers[s.subFunctionId];
      if (a && a !== s.rsvp) await tx.guestSubFunction.update({ where: { id: s.id }, data: { rsvp: a } });
    }
    await tx.guest.update({
      where: { id: g.id },
      data: {
        rsvpStatus: status,
        rsvpAt: new Date(),
        rsvpVia: via,
        ...(c ? { rsvpHeadcount: c.headcount, rsvpGents: c.gents, rsvpLadies: c.ladies, rsvpKids: c.kids } : {}),
        ...(preferences ? { preferences: preferences as Prisma.InputJsonValue } : {}),
      },
    });
    await syncArrangements(tx, g.id, old);
  });
  return status;
}

/** Turns a submitted form into answers. `strict` applies the limits that hold for guests but not for the organiser. */
function readForm(g: ReplyGuest, input: unknown, strict: boolean) {
  const data = rsvpSchema.parse(input);
  const own = new Set(g.subFunctions.map((s) => s.subFunctionId));
  if (Object.keys(data.answers).some((id) => !own.has(id))) throw errors.invalid("This invitation has changed. Reload the page.");
  if (strict && [...own].some((id) => !data.answers[id])) throw errors.invalid("Please answer for each part of the event.");
  const coming = Object.values(data.answers).some((a) => a !== "NO");
  let counts: Counts = NO_COUNTS;
  if (coming && [data.headcount, data.gentsCount, data.ladiesCount, data.kidsCount].some((v) => v !== null && v !== undefined)) {
    const c = computeHeadcount({ ...data, expectedHeadcount: data.headcount });
    counts = { headcount: c.expectedHeadcount, gents: c.gentsCount, ladies: c.ladiesCount, kids: c.kidsCount };
  }
  if (strict && g.function.rsvpLimitToInvited && (counts.headcount ?? 0) > g.expectedHeadcount) {
    throw errors.invalid(`This invitation is for up to ${g.expectedHeadcount}. Please contact ${g.function.hostName} if more people want to come.`);
  }
  return { data, counts };
}

export async function submitRsvp(token: string, input: unknown) {
  const g = await byToken(token);
  if (!g) throw errors.notFound("This invitation link does not work any more.");
  const ent = await getEntitlement(prisma, g.functionId);
  const state = replyState(g.function, ent, lastDayOf(g));
  if (state !== "OPEN") throw new ApiError(410, "RSVP_CLOSED", "Replies are closed. Please contact the host.");
  const { data, counts } = readForm(g, input, true);
  const prefs = data.preferences
    ? cleanPreferences((g.preferences ?? {}) as Preferences, data.preferences, askedKeys(g.function, ent, g), askedCustom(g.function, ent))
    : undefined;
  if (data.message) await assertCanMessage(g, ent);
  const status = await saveAnswer(g, data.answers, counts, prefs, "WEB");
  if (data.message) await addWebMessage(g, data.message);
  return { status };
}

async function assertCanMessage(g: ReplyGuest, ent: Entitlement) {
  if (!g.function.guestMessages || !ent.features.has("MESSAGES")) throw errors.forbidden("Messages are turned off for this event.");
  const today = await prisma.guestMessage.count({ where: { guestId: g.id, direction: "IN", createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
  if (today >= MAX_MESSAGES_PER_DAY) throw new ApiError(429, "TOO_MANY", "You have sent many messages today. Please try again tomorrow.");
}
const addWebMessage = (g: ReplyGuest, body: string) =>
  prisma.guestMessage.create({ data: { functionId: g.functionId, guestId: g.id, direction: "IN", kind: "MESSAGE", channel: "WEB", body } });

/** A greeting without changing the answer. Works after the deadline and after the event too. */
export async function submitGuestMessage(token: string, input: unknown) {
  const g = await byToken(token);
  if (!g) throw errors.notFound("This invitation link does not work any more.");
  const { message } = guestMessageSchema.parse(input);
  await assertCanMessage(g, await getEntitlement(prisma, g.functionId));
  await addWebMessage(g, message);
  return { ok: true };
}

/** For guests who answer by phone or in person. */
export async function recordRsvp(access: Access, guestId: string, input: unknown) {
  const own = await loadGuest(access, guestId);
  if (!access.perms.isManager && own.addedByMembershipId !== access.membership.id) {
    throw errors.forbidden(canEditGuest(access, own) ? undefined : "You can only record answers for guests you added.");
  }
  const g = await prisma.guest.findUniqueOrThrow({ where: { id: own.id }, include: guestForReply });
  const { data, counts } = readForm(g, input, false);
  return { status: await saveAnswer(g, data.answers, counts, undefined, "ORGANISER") };
}

export async function getRsvpForGuest(access: Access, guestId: string) {
  const own = await loadGuest(access, guestId);
  const g = await prisma.guest.findUniqueOrThrow({ where: { id: own.id }, include: { ...guestForReply, messages: { orderBy: { createdAt: "asc" }, take: 100 } } });
  return {
    status: g.rsvpStatus,
    via: g.rsvpVia,
    at: g.rsvpAt?.toISOString() ?? null,
    headcount: g.rsvpHeadcount,
    expected: g.expectedHeadcount,
    parts: g.subFunctions.sort((a, b) => a.subFunction.sortOrder - b.subFunction.sortOrder).map((s) => ({ id: s.subFunctionId, name: s.subFunction.name, answer: s.rsvp })),
    messages: g.messages.filter((m) => m.body).map((m) => ({ id: m.id, mine: m.direction === "OUT", body: m.body, at: m.createdAt.toISOString() })),
  };
}

/** A tapped button or a plain "yes" on WhatsApp answers for every part. Returns false when replies are closed. */
export async function answerFromWhatsApp(guestId: string, answer: "YES" | "NO" | "MAYBE"): Promise<boolean> {
  const g = await prisma.guest.findUniqueOrThrow({ where: { id: guestId }, include: guestForReply });
  if (replyState(g.function, await getEntitlement(prisma, g.functionId), lastDayOf(g)) !== "OPEN") return false;
  // Keep the numbers when someone repeats an answer they already gave in detail.
  if (g.rsvpStatus === answer) return true;
  await saveAnswer(g, Object.fromEntries(g.subFunctions.map((s) => [s.subFunctionId, answer])), undefined, undefined, "WHATSAPP");
  return true;
}

// ---------- Summary for managers ----------

export async function rsvpSummary(access: Access) {
  const functionId = access.fn.id;
  const where: Prisma.GuestWhereInput = {
    functionId, deletedAt: null, planStatus: { not: "EXCLUDED" },
    ...(access.perms.canBrowseAll ? {} : { addedByMembershipId: access.membership.id }),
  };
  const [subs, guests] = await Promise.all([
    prisma.subFunction.findMany({ where: { functionId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    prisma.guest.findMany({
      where,
      select: { rsvpStatus: true, expectedHeadcount: true, rsvpHeadcount: true, preferences: true, subFunctions: { select: { subFunctionId: true, rsvp: true } } },
    }),
  ]);
  const people = (g: { rsvpHeadcount: number | null; expectedHeadcount: number }) => g.rsvpHeadcount ?? g.expectedHeadcount;
  const empty = () => ({ YES: 0, MAYBE: 0, NO: 0, PENDING: 0, people: 0 });
  const total = empty();
  const parts = new Map(subs.map((s) => [s.id, { id: s.id, name: s.name, ...empty() }]));
  const food: Record<string, number> = {};
  const allergies: string[] = [];
  for (const g of guests) {
    total[g.rsvpStatus] += 1;
    if (g.rsvpStatus === "YES") total.people += people(g);
    for (const s of g.subFunctions) {
      const p = parts.get(s.subFunctionId);
      if (!p) continue;
      p[s.rsvp] += 1;
      if (s.rsvp === "YES") p.people += people(g);
    }
    if (g.rsvpStatus !== "YES") continue;
    const prefs = (g.preferences ?? {}) as Preferences;
    if (prefs.diet && typeof prefs.diet === "object") for (const [k, n] of Object.entries(prefs.diet)) food[k] = (food[k] ?? 0) + n;
    if (typeof prefs.allergies === "string") allergies.push(prefs.allergies);
  }
  return { total, parts: [...parts.values()], food: Object.entries(food).sort((a, b) => b[1] - a[1]), allergies };
}
export type RsvpSummary = Awaited<ReturnType<typeof rsvpSummary>>;
