import type { EventFunction, Membership } from "@prisma/client";
import { prisma } from "./db";
import { ApiError, errors } from "./http";
import { displayNameFor, requireUser, type CurrentUser } from "./session";

export interface Perms {
  isSuperAdmin: boolean;
  isManager: boolean;
  canBrowseAll: boolean;
  canSearchName: boolean;
  canSearchPhone: boolean;
  canVerify: boolean;
  canEditAnyGuest: boolean;
  canSeeReport: boolean;
  canManageSettings: boolean;
  canCheckIn: boolean;
}

export interface Access {
  user: CurrentUser;
  fn: EventFunction;
  membership: Membership;
  perms: Perms;
}

/** Role checks only. Entitlement limits live in entitlements.ts. */
export function permsFor(m: Membership): Perms {
  const isSuperAdmin = m.role === "SUPER_ADMIN";
  const isOwner = isSuperAdmin || m.role === "OWNER"; // the organiser who created the event
  const isManager = isOwner || m.role === "FUNCTION_MANAGER";
  return {
    isSuperAdmin,
    isManager,
    canBrowseAll: isManager || m.canBrowseAllGuests,
    canSearchName: isManager || m.canSearchExistingByName,
    canSearchPhone: isManager || m.canSearchExistingByPhone,
    canVerify: isManager || m.canVerifyGuests,
    canEditAnyGuest: isManager,
    canSeeReport: isManager,
    canManageSettings: isOwner,
    canCheckIn: isManager || m.canCheckIn,
  };
}

/** Finds the caller's membership. The Super Admin gets one created on first visit. */
export async function loadMembership(
  user: CurrentUser,
  fn: EventFunction,
): Promise<Membership | null> {
  if (user.isSuperAdmin) {
    return prisma.membership.upsert({
      where: { functionId_userId: { functionId: fn.id, userId: user.id } },
      update: { role: "SUPER_ADMIN", status: "APPROVED" },
      create: {
        functionId: fn.id,
        userId: user.id,
        role: "SUPER_ADMIN",
        status: "APPROVED",
        displayName: displayNameFor(user),
        canBrowseAllGuests: true,
        canSearchExistingByName: true,
        canSearchExistingByPhone: true,
        canVerifyGuests: true,
        approvedAt: new Date(),
      },
    });
  }
  return prisma.membership.findUnique({
    where: { functionId_userId: { functionId: fn.id, userId: user.id } },
  });
}

/**
 * The single gate for function-scoped data. Re-reads the membership from Postgres.
 * A function the caller does not belong to looks the same as one that does not exist (404).
 */
export async function requireAccess(
  functionId: string,
  opts: { allowPending?: boolean; user?: CurrentUser } = {},
): Promise<Access> {
  const user = opts.user ?? (await requireUser());
  const fn = await prisma.eventFunction.findUnique({ where: { id: functionId } });
  if (!fn) throw errors.notFound("Function not found.");
  const membership = await loadMembership(user, fn);
  if (!membership) throw errors.notFound("Function not found.");
  if (membership.status === "BLOCKED") {
    throw errors.forbidden("Your access to this function has been blocked.", "BLOCKED");
  }
  if (membership.status === "PENDING" && !opts.allowPending) {
    throw errors.forbidden("Waiting for approval from the organiser.", "PENDING");
  }
  return { user, fn, membership, perms: permsFor(membership) };
}

export function requireSettings(access: Access): void {
  if (!access.perms.canManageSettings) {
    throw errors.forbidden("Only the organiser can change settings.");
  }
}

export function requireManager(access: Access): void {
  if (!access.perms.isManager) throw errors.forbidden();
}

export function assertContributorCanWrite(access: Access): void {
  if (access.fn.isListFinalized && access.membership.role === "CONTRIBUTOR") {
    throw new ApiError(403, "LIST_FINALIZED", "The list is finalized. Ask the organiser.");
  }
}
