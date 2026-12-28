import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { requireSettings, type Access } from "../access";
import { assertFeature } from "../entitlements";
import { FREE_PLAN, type Feature } from "../plans";
import { getSite } from "./plans";
import { sameName } from "../same-name";
import { displayNameFor, type CurrentUser } from "../session";
import {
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

/** The site owner always may. Approved customers may, up to a number of events, and everyone else only when sign-up is open. */
export async function canCreateFunctions(user: CurrentUser): Promise<{ allowed: boolean; reason?: string; planKey: string }> {
  if (user.isSuperAdmin) return { allowed: true, planKey: "PRO" }; // the site owner can change it on the Site page
  if (!user.email) return { allowed: false, planKey: FREE_PLAN, reason: "You are signed in with WhatsApp, which is only for helping with one event. Sign out, then continue with Google or your email." };
  const [site, customer] = await Promise.all([getSite(), prisma.customer.findUnique({ where: { userId: user.id }, include: { subscription: true } })]);
  const planKey = (customer?.status === "ACTIVE" && customer.subscription?.planKey) || FREE_PLAN;
  if (customer?.status === "PAUSED") return { allowed: false, planKey, reason: "Your account is paused, so you cannot create new events." };
  if (customer?.status !== "ACTIVE" && !site.openSignup) return { allowed: false, planKey, reason: "Register first. You can create events after your account is approved." };
  const max = customer?.maxEvents ?? site.maxEventsPerUser;
  const mine = await prisma.eventFunction.count({ where: { createdByUserId: user.id } });
  if (mine >= max) return { allowed: false, planKey, reason: `You can create up to ${max} events.` };
  return { allowed: true, planKey };
}

/** Creates the function with its type presets in one transaction. */
export async function createFunction(user: CurrentUser, input: unknown) {
  const may = await canCreateFunctions(user);
  if (!may.allowed) throw errors.forbidden(may.reason);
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
        timeZone: data.timeZone,
        planKey: may.planKey,
      },
    });
    await tx.functionEntitlement.create({ data: { functionId: fn.id } });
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
        role: user.isSuperAdmin ? "SUPER_ADMIN" : "OWNER",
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
  const { eventDate, rsvpDeadline, customQuestions, ...rest } = data;
  // Costs on the site's own AI keys go to the site owner.
  if (data.aiSiteKey !== undefined && !access.perms.isSuperAdmin) throw errors.forbidden("Only the site owner can let an event use the site's AI key.");
  const needs: [unknown, Feature][] = [
    [data.aiEnabled, "ASSISTANT"],
    [data.rsvpEnabled, "RSVP"],
    [data.passEnabled, "ENTRY_PASS"],
    [data.askAll?.length, "PREFERENCES"],
    [data.askSpecial?.length, "SPECIAL_CARE"],
    [customQuestions?.length, "CUSTOM_QUESTIONS"],
  ];
  for (const [on, feature] of needs) if (on) await assertFeature(prisma, access.fn.id, feature);
  // The unique index decides, so two events saving the same name at once cannot both get it.
  return prisma.eventFunction.update({
    where: { id: access.fn.id },
    data: {
      ...rest,
      ...(data.slug !== undefined && access.fn.slug && data.slug !== access.fn.slug
        ? { oldSlugs: [...access.fn.oldSlugs.filter((s) => s !== access.fn.slug), access.fn.slug].slice(-5) }
        : {}),
      ...(eventDate ? { eventDate: toDate(eventDate) } : {}),
      ...(rsvpDeadline !== undefined ? { rsvpDeadline: rsvpDeadline ? toDate(rsvpDeadline) : null } : {}),
      ...(customQuestions ? { customQuestions } : {}),
    },
  }).catch((e: unknown) => {
    if (data.slug && (e as { code?: string })?.code === "P2002") throw new ApiError(409, "ADDRESS_TAKEN", "Another event already uses this address. Choose a different one.");
    throw e;
  });
}

/** Deletes the event and everything that belongs to it. Only the monthly assistant costs stay, without the event. */
export async function deleteFunction(access: Access, input: unknown) {
  if (!access.perms.canManageSettings) throw errors.forbidden("Only the organiser can delete this event.");
  const typed = (input as { confirmName?: unknown } | null)?.confirmName;
  if (typeof typed !== "string" || !sameName(typed, access.fn.name)) throw errors.invalid("Type the event's name exactly to delete it.");
  const { id } = access.fn;
  await prisma.$transaction(async (tx) => {
    // Locked first, so nobody can add a guest halfway through.
    await tx.$queryRaw`SELECT 1 AS ok FROM "Function" WHERE id = ${id} FOR UPDATE`;
    await tx.guest.deleteMany({ where: { functionId: id } }); // before the members who added them
    await tx.user.deleteMany({ where: { helperInvite: { functionId: id } } }); // accounts made only for this event
    const { count } = await tx.eventFunction.deleteMany({ where: { id } });
    if (!count) throw errors.notFound("Function not found.");
  }, { timeout: 30_000 });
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
