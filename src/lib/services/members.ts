import { randomBytes } from "node:crypto";
import { Prisma, type InviteLink, type Role } from "@prisma/client";
import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { loadMembership, requireAccess, requireSettings, type Access } from "../access";
import { assertCanApproveMember, canApproveAnotherMember, countApprovedMembers, getEntitlement } from "../entitlements";
import { displayNameFor, type CurrentUser } from "../session";
import {
  displayNameSchema,
  inviteCreateSchema,
  inviteUpdateSchema,
  memberUpdateSchema,
} from "../validation";

// ---------- Invite links ----------

/** Built from AUTH_URL so links never point at localhost or a preview deployment by accident. */
export function inviteUrl(token: string): string {
  const base = (process.env.AUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
  return `${base}/join/${token}`;
}

export type InviteState = "ACTIVE" | "REVOKED" | "EXPIRED" | "USED_UP";

export function inviteState(link: InviteLink, now = new Date()): InviteState {
  if (link.revokedAt) return "REVOKED";
  if (link.expiresAt && link.expiresAt <= now) return "EXPIRED";
  if (link.maxUses !== null && link.useCount >= link.maxUses) return "USED_UP";
  return "ACTIVE";
}

function inviteDto(link: InviteLink) {
  return {
    id: link.id,
    url: inviteUrl(link.token),
    role: link.role,
    requiresApproval: link.requiresApproval,
    label: link.label,
    expiresAt: link.expiresAt?.toISOString() ?? null,
    maxUses: link.maxUses,
    useCount: link.useCount,
    state: inviteState(link),
    createdAt: link.createdAt.toISOString(),
  };
}

export async function listInviteLinks(access: Access) {
  requireSettings(access);
  const links = await prisma.inviteLink.findMany({
    where: { functionId: access.fn.id },
    orderBy: { createdAt: "desc" },
  });
  return links.map(inviteDto);
}

export async function createInviteLink(access: Access, input: unknown) {
  requireSettings(access);
  const data = inviteCreateSchema.parse(input);
  const link = await prisma.inviteLink.create({
    data: {
      functionId: access.fn.id,
      token: randomBytes(24).toString("base64url"), // 192 bits
      role: data.role,
      requiresApproval: data.requiresApproval,
      label: data.label ?? null,
      expiresAt: data.expiresAt ?? null,
      maxUses: data.maxUses ?? null,
      createdById: access.user.id,
    },
  });
  return inviteDto(link);
}

export async function setInviteRevoked(access: Access, id: string, input: unknown) {
  requireSettings(access);
  const { revoked } = inviteUpdateSchema.parse(input);
  const link = await prisma.inviteLink.findFirst({ where: { id, functionId: access.fn.id } });
  if (!link) throw errors.notFound("Invite link not found.");
  const updated = await prisma.inviteLink.update({
    where: { id: link.id },
    data: { revokedAt: revoked ? new Date() : null },
  });
  return inviteDto(updated);
}

export async function getInvitePreview(token: string) {
  const link = await prisma.inviteLink.findUnique({ where: { token }, include: { function: true } });
  if (!link) return { valid: false as const, state: "INVALID" as const };
  const state = inviteState(link);
  return {
    valid: state === "ACTIVE",
    state,
    functionId: link.functionId,
    functionName: link.function.name,
    role: link.role,
    requiresApproval: link.requiresApproval,
  };
}

function flagsForRole(role: Role) {
  const all = role !== "CONTRIBUTOR";
  return {
    canBrowseAllGuests: all,
    canSearchExistingByName: all,
    canSearchExistingByPhone: all,
    canVerifyGuests: all,
  };
}

const invalidInvite = () => new ApiError(410, "INVITE_INVALID", "This invite link is no longer valid.");

/** PENDING when the link needs approval (or the member limit is reached), else APPROVED. */
export async function joinWithToken(user: CurrentUser, token: string) {
  const link = await prisma.inviteLink.findUnique({ where: { token }, include: { function: true } });
  if (!link) throw invalidInvite();
  const functionId = link.functionId;
  if (!user.email) throw errors.forbidden("You are signed in with WhatsApp, which is only for helping with one event. Sign out, then continue with Google or your email.");

  const existing = await loadMembership(user, link.function);
  if (existing) {
    return { functionId, status: existing.status, role: existing.role, alreadyMember: true };
  }
  if (inviteState(link) !== "ACTIVE") throw invalidInvite();

  try {
    const membership = await prisma.$transaction(async (tx) => {
      const autoApprove = !link.requiresApproval && (await canApproveAnotherMember(tx, functionId));
      const m = await tx.membership.create({
        data: {
          functionId,
          userId: user.id,
          role: link.role === "FUNCTION_MANAGER" ? link.role : "CONTRIBUTOR",
          status: autoApprove ? "APPROVED" : "PENDING",
          displayName: displayNameFor(user),
          joinedViaInviteId: link.id,
          approvedAt: autoApprove ? new Date() : null,
          ...flagsForRole(link.role),
        },
      });
      await tx.inviteLink.update({ where: { id: link.id }, data: { useCount: { increment: 1 } } });
      return m;
    });
    return { functionId, status: membership.status, role: membership.role, alreadyMember: false };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const m = await prisma.membership.findUniqueOrThrow({
        where: { functionId_userId: { functionId, userId: user.id } },
      });
      return { functionId, status: m.status, role: m.role, alreadyMember: true };
    }
    throw e;
  }
}

// ---------- Members ----------

export async function listMembers(access: Access) {
  requireSettings(access);
  const functionId = access.fn.id;
  const [members, ent, approved] = await Promise.all([
    prisma.membership.findMany({
      where: { functionId },
      include: { user: { select: { email: true, image: true, helperInvite: { select: { phoneE164: true } } } }, _count: { select: { guestsAdded: { where: { deletedAt: null } } } } },
      orderBy: [{ status: "asc" }, { displayName: "asc" }],
    }),
    getEntitlement(prisma, functionId),
    countApprovedMembers(prisma, functionId),
  ]);
  const order = { PENDING: 0, APPROVED: 1, BLOCKED: 2 } as const;
  return {
    approvedCount: approved,
    maxApprovedMembers: ent.maxApprovedMembers,
    members: members
      .sort((a, b) => order[a.status] - order[b.status] || a.displayName.localeCompare(b.displayName))
      .map((m) => ({
        id: m.id,
        displayName: m.displayName,
        email: m.user.email,
        phone: m.user.helperInvite?.phoneE164 ?? null,
        role: m.role,
        status: m.status,
        canBrowseAllGuests: m.canBrowseAllGuests,
        canSearchExistingByName: m.canSearchExistingByName,
        canSearchExistingByPhone: m.canSearchExistingByPhone,
        canVerifyGuests: m.canVerifyGuests,
        canCheckIn: m.canCheckIn,
        guestsAdded: m._count.guestsAdded,
        createdAt: m.createdAt.toISOString(),
      })),
  };
}

export async function updateMember(access: Access, id: string, input: unknown) {
  requireSettings(access);
  const data = memberUpdateSchema.parse(input);
  const m = await prisma.membership.findFirst({ where: { id, functionId: access.fn.id } });
  if (!m) throw errors.notFound("Member not found.");
  if (m.role === "SUPER_ADMIN") throw errors.forbidden("The Super Admin cannot be changed here.");
  if (m.role === "OWNER") throw errors.forbidden("The organiser cannot be changed here.");

  return prisma.$transaction(async (tx) => {
    const approving = data.status === "APPROVED" && m.status !== "APPROVED";
    if (approving) {
      await assertCanApproveMember(tx, access.fn.id);
      await tx.helperInvite.updateMany({ where: { functionId: access.fn.id, userId: m.userId }, data: { revokedAt: null } });
    }
    const updated = await tx.membership.update({
      where: { id: m.id },
      data: {
        ...data,
        ...(approving ? { approvedAt: new Date(), approvedById: access.membership.id } : {}),
      },
    });
    return { id: updated.id, status: updated.status, role: updated.role };
  });
}

/** A member edits their own display name, also while still pending. */
export async function updateMyDisplayName(functionId: string, input: unknown) {
  const access = await requireAccess(functionId, { allowPending: true });
  const { displayName } = displayNameSchema.parse(input);
  const m = await prisma.membership.update({
    where: { id: access.membership.id },
    data: { displayName },
  });
  return { displayName: m.displayName };
}
