import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { errors } from "../http";
import { requireSettings, type Access } from "../access";
import { displayNameFor, type CurrentUser } from "../session";
import {
  DEFAULT_ENTITLEMENT,
  DEFAULT_LOCATIONS,
  categoryKey,
  getFunctionType,
} from "../presets";
import {
  functionCreateSchema,
  functionUpdateSchema,
  profileUpdateSchema,
  type FunctionCreateInput,
} from "../validation";

export const toDate = (d: string) => new Date(`${d}T00:00:00.000Z`);

type ProfileInput = NonNullable<FunctionCreateInput["profile"]>;

function profileData(p: ProfileInput | undefined) {
  if (!p) return {};
  const { rsvpContacts, extra, ...rest } = p;
  return {
    ...rest,
    rsvpContacts: rsvpContacts ? (rsvpContacts as Prisma.InputJsonValue) : Prisma.JsonNull,
    extra: extra ? (extra as Prisma.InputJsonValue) : Prisma.JsonNull,
  };
}

/** Super Admin only. Creates the function with its type presets in one transaction. */
export async function createFunction(user: CurrentUser, input: unknown) {
  if (!user.isSuperAdmin) throw errors.forbidden("Only the Super Admin can create functions.");
  const data = functionCreateSchema.parse(input);
  const preset = getFunctionType(data.type);
  if (!preset) throw errors.invalid("Unknown function type.");
  const eventDate = toDate(data.eventDate);

  return prisma.$transaction(async (tx) => {
    const fn = await tx.eventFunction.create({
      data: {
        name: data.name,
        type: data.type,
        eventDate,
        venueName: data.venueName,
        venueCity: data.venueCity,
        hostName: data.hostName,
        hostPhone: data.hostPhone ?? null,
        notes: data.notes ?? null,
        createdByUserId: user.id,
      },
    });
    await tx.functionEntitlement.create({ data: { functionId: fn.id, ...DEFAULT_ENTITLEMENT } });
    await tx.functionProfile.create({ data: { functionId: fn.id, ...profileData(data.profile) } });
    if (data.relatives?.length) {
      await tx.functionRelative.createMany({
        data: data.relatives.map((r, i) => ({ ...r, functionId: fn.id, sortOrder: i })),
      });
    }
    await tx.subFunction.createMany({
      data: preset.subFunctions.map((s, i) => ({
        functionId: fn.id,
        name: s.name,
        isMain: !!s.isMain,
        sortOrder: i,
        date: s.isMain ? eventDate : null,
        venueName: s.isMain ? data.venueName : null,
      })),
    });
    await tx.category.createMany({
      data: preset.categories.map((name) => ({ functionId: fn.id, name, nameKey: categoryKey(name) })),
    });
    await tx.location.createMany({
      data: DEFAULT_LOCATIONS.map((name, i) => ({ functionId: fn.id, name, sortOrder: i })),
    });
    await tx.membership.create({
      data: {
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
    return fn;
  });
}

/** Functions the user can open: their non-blocked memberships, or all functions for the Super Admin. */
export async function listFunctionsForUser(user: CurrentUser) {
  if (user.isSuperAdmin) {
    const fns = await prisma.eventFunction.findMany({ orderBy: { eventDate: "asc" } });
    return fns.map((f) => ({ ...summary(f), role: "SUPER_ADMIN" as const, status: "APPROVED" as const }));
  }
  const memberships = await prisma.membership.findMany({
    where: { userId: user.id, status: { not: "BLOCKED" } },
    include: { function: true },
    orderBy: { function: { eventDate: "asc" } },
  });
  return memberships.map((m) => ({ ...summary(m.function), role: m.role, status: m.status }));
}

function summary(f: { id: string; name: string; type: string; eventDate: Date; venueCity: string }) {
  return {
    id: f.id,
    name: f.name,
    type: f.type,
    typeLabel: getFunctionType(f.type)?.label ?? f.type,
    eventDate: f.eventDate.toISOString().slice(0, 10),
    venueCity: f.venueCity,
  };
}

export async function updateFunction(access: Access, input: unknown) {
  requireSettings(access);
  const data = functionUpdateSchema.parse(input);
  const { eventDate, ...rest } = data;
  return prisma.eventFunction.update({
    where: { id: access.fn.id },
    data: { ...rest, ...(eventDate ? { eventDate: toDate(eventDate) } : {}) },
  });
}

export async function getProfile(access: Access) {
  const [profile, relatives] = await Promise.all([
    prisma.functionProfile.findUnique({ where: { functionId: access.fn.id } }),
    prisma.functionRelative.findMany({
      where: { functionId: access.fn.id },
      orderBy: { sortOrder: "asc" },
    }),
  ]);
  return { profile, relatives };
}

export async function updateProfile(access: Access, input: unknown) {
  requireSettings(access);
  const { relatives, ...p } = profileUpdateSchema.parse(input);
  const functionId = access.fn.id;
  await prisma.$transaction(async (tx) => {
    const data = profileData(p);
    await tx.functionProfile.upsert({
      where: { functionId },
      update: data,
      create: { functionId, ...data },
    });
    if (relatives) {
      await tx.functionRelative.deleteMany({ where: { functionId } });
      if (relatives.length) {
        await tx.functionRelative.createMany({
          data: relatives.map((r, i) => ({ ...r, functionId, sortOrder: i })),
        });
      }
    }
  });
  return getProfile(access);
}

/** Share of profile fields filled in, for "Card details: 60% complete". */
export function profileCompletion(
  profile: Record<string, unknown> | null,
  relativesCount: number,
  type: string,
): number {
  if (getFunctionType(type)?.profile !== "WEDDING") return relativesCount > 0 ? 100 : 0;
  const keys = [
    "brideName", "brideFatherName", "brideMotherName", "brideHouseName", "bridePlace",
    "groomName", "groomFatherName", "groomMotherName", "groomHouseName", "groomPlace",
    "invitationNote",
  ];
  const filled = keys.filter((k) => !!profile?.[k]).length + (relativesCount > 0 ? 1 : 0);
  return Math.round((filled / (keys.length + 1)) * 100);
}
