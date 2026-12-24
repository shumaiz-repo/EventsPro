import { randomBytes } from "node:crypto";
import type { SelfAddLink } from "@prisma/client";
import { guestBase } from "../address";
import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { requireManager, type Access } from "../access";
import { normalizePhone } from "../phone";
import { inviteUpdateSchema, requestDismissSchema, selfAddLinkSchema, selfAddSchema } from "../validation";
import { assertRefsInFunction, computeHeadcount } from "./guests";

// "Add yourself" links: a public form that puts families in a waiting list.
// Nothing reaches the guest list until a manager approves it on the review screen.

const MAX_PER_HOUR = 200;
const MAX_WAITING = 1000;

export const selfAddUrl = (token: string, slug: string | null) => `${guestBase(slug)}/add-me/${token}`;

type LinkState = "OPEN" | "CLOSED" | "EXPIRED";

function linkState(link: SelfAddLink, now = new Date()): LinkState {
  if (link.closedAt) return "CLOSED";
  if (link.expiresAt && link.expiresAt <= now) return "EXPIRED";
  return "OPEN";
}

export async function listSelfAddLinks(access: Access) {
  requireManager(access);
  const links = await prisma.selfAddLink.findMany({
    where: { functionId: access.fn.id },
    include: { _count: { select: { requests: true } } },
    orderBy: { createdAt: "desc" },
  });
  return links.map((l) => ({
    id: l.id,
    url: selfAddUrl(l.token, access.fn.slug),
    label: l.label,
    subFunctionIds: l.subFunctionIds,
    expiresAt: l.expiresAt?.toISOString() ?? null,
    state: linkState(l),
    received: l._count.requests,
  }));
}
export type SelfAddLinkDto = Awaited<ReturnType<typeof listSelfAddLinks>>[number];

export async function createSelfAddLink(access: Access, input: unknown) {
  requireManager(access);
  const data = selfAddLinkSchema.parse(input);
  await assertRefsInFunction(prisma, access.fn.id, data);
  const link = await prisma.selfAddLink.create({
    data: {
      functionId: access.fn.id,
      token: randomBytes(24).toString("base64url"),
      label: data.label ?? null,
      subFunctionIds: [...new Set(data.subFunctionIds)],
      categoryId: data.categoryId ?? null,
      expiresAt: data.expiresAt ?? null,
      createdByMembershipId: access.membership.id,
    },
  });
  return { id: link.id, url: selfAddUrl(link.token, access.fn.slug) };
}

export async function setSelfAddLinkClosed(access: Access, id: string, input: unknown) {
  requireManager(access);
  const { revoked } = inviteUpdateSchema.parse(input);
  const r = await prisma.selfAddLink.updateMany({
    where: { id, functionId: access.fn.id },
    data: { closedAt: revoked ? new Date() : null },
  });
  if (!r.count) throw errors.notFound("Link not found.");
  return { ok: true };
}

// ---------- The public form (no sign-in) ----------

async function openLink(token: string) {
  const link = await prisma.selfAddLink.findUnique({ where: { token }, include: { function: true } });
  if (!link || linkState(link) !== "OPEN" || link.function.isListFinalized) return null;
  return link;
}

/** Only what a guest would see on an invitation, never anything from the guest list. */
export async function getSelfAddForm(token: string) {
  const link = await openLink(token);
  if (!link) return null;
  const fn = link.function;
  const locations = await prisma.location.findMany({
    where: { functionId: fn.id, isHidden: false },
    select: { id: true, name: true },
    orderBy: { sortOrder: "asc" },
  });
  return {
    functionName: fn.name,
    hostName: fn.hostName,
    eventDate: fn.eventDate.toISOString().slice(0, 10),
    venueCity: fn.venueCity,
    kidsAgeLimit: fn.kidsAgeLimit,
    defaultCountryCode: fn.defaultCountryCode,
    locations,
  };
}

export async function submitSelfAdd(token: string, input: unknown) {
  const link = await openLink(token);
  if (!link) throw new ApiError(410, "LINK_CLOSED", "This link is no longer open. Ask the family for a new one.");
  // People never see this field; form-filling bots do.
  if ((input as { website?: unknown } | null)?.website) return { ok: true };

  const data = selfAddSchema.parse(input);
  if (!normalizePhone(data.phone, link.function.defaultCountryCode).valid) {
    throw errors.invalid("Enter a valid phone number.", { field: "phone" });
  }
  await assertRefsInFunction(prisma, link.functionId, { locationId: data.locationId });
  const counts = computeHeadcount({ ...data, expectedHeadcount: data.headcount });

  const [lastHour, waiting] = await Promise.all([
    prisma.guestRequest.count({ where: { linkId: link.id, createdAt: { gt: new Date(Date.now() - 3_600_000) } } }),
    prisma.guestRequest.count({ where: { functionId: link.functionId, status: "PENDING" } }),
  ]);
  if (lastHour >= MAX_PER_HOUR || waiting >= MAX_WAITING) {
    throw new ApiError(429, "TOO_MANY", "Too many people are using this link right now. Try again later.");
  }

  await prisma.guestRequest.create({
    data: {
      functionId: link.functionId,
      linkId: link.id,
      name: data.name.replace(/\s+/g, " "),
      phoneRaw: data.phone,
      locationId: data.locationId ?? null,
      headcount: counts.expectedHeadcount,
      gentsCount: counts.gentsCount,
      ladiesCount: counts.ladiesCount,
      kidsCount: counts.kidsCount,
      notes: data.notes ?? null,
    },
  });
  // Says nothing about whether the number is already invited.
  return { ok: true };
}

// ---------- Waiting list ----------

export async function countWaiting(access: Access): Promise<number> {
  if (!access.perms.isManager) return 0;
  return prisma.guestRequest.count({ where: { functionId: access.fn.id, status: "PENDING" } });
}

export async function listWaiting(access: Access) {
  requireManager(access);
  const functionId = access.fn.id;
  const [requests, categories, locations, subFunctions] = await Promise.all([
    prisma.guestRequest.findMany({
      where: { functionId, status: "PENDING" },
      include: { link: true },
      orderBy: { createdAt: "asc" },
      take: 200, // approve these, and the next ones show up
    }),
    prisma.category.findMany({ where: { functionId } }),
    prisma.location.findMany({ where: { functionId } }),
    prisma.subFunction.findMany({ where: { functionId } }),
  ]);
  const subIds = new Set(subFunctions.map((s) => s.id));
  return requests.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phoneRaw,
    headcount: r.headcount,
    gents: r.gentsCount,
    ladies: r.ladiesCount,
    kids: r.kidsCount,
    notes: r.notes ?? "",
    location: locations.find((l) => l.id === r.locationId)?.name ?? "",
    category: categories.find((c) => c.id === r.link.categoryId)?.name ?? "",
    subFunctionIds: r.link.subFunctionIds.filter((id) => subIds.has(id)),
  }));
}
export type WaitingDto = Awaited<ReturnType<typeof listWaiting>>[number];

export async function dismissRequests(access: Access, input: unknown) {
  requireManager(access);
  const { ids } = requestDismissSchema.parse(input);
  const r = await prisma.guestRequest.updateMany({
    where: { functionId: access.fn.id, status: "PENDING", id: { in: ids } },
    data: { status: "DISMISSED" },
  });
  return { dismissed: r.count };
}
