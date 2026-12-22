import { prisma, type Tx } from "../db";
import { errors } from "../http";
import { requireSettings, type Access } from "../access";
import { DEFAULT_PLANS, FEATURE_KEYS, FREE_PLAN, type Feature, type PlanDef } from "../plans";
import { requireUser } from "../session";
import { eventPlanSchema, planRequestSchema, planSchema, siteSchema } from "../validation";

// Plans and site-wide settings. Only the site owner (Super Admin) changes them.

export async function loadPlans(db: Tx = prisma): Promise<PlanDef[]> {
  const rows = await db.sitePlan.findMany();
  return DEFAULT_PLANS.map((d) => {
    const r = rows.find((x) => x.key === d.key);
    if (!r) return d;
    return {
      key: d.key,
      name: r.name,
      price: r.price === null ? null : Number(r.price),
      maxGuests: r.maxGuests,
      maxApprovedMembers: r.maxApprovedMembers,
      maxSubFunctions: r.maxSubFunctions,
      features: FEATURE_KEYS.filter((k) => r.features.includes(k)) as Feature[],
    };
  });
}

export async function getSite() {
  const s = await prisma.siteSetting.findUnique({ where: { id: "site" } });
  return { openSignup: s?.openSignup ?? false, maxEventsPerUser: s?.maxEventsPerUser ?? 3, currency: s?.currency ?? "USD" };
}

async function requireSiteOwner() {
  const user = await requireUser();
  if (!user.isSuperAdmin) throw errors.forbidden("Only the site owner can do this.");
  return user;
}

export async function savePlan(key: string, input: unknown) {
  await requireSiteOwner();
  if (!DEFAULT_PLANS.some((p) => p.key === key)) throw errors.notFound("Plan not found.");
  const data = planSchema.parse(input);
  if (key === FREE_PLAN && data.price) throw errors.invalid("The free plan has no price.");
  await prisma.sitePlan.upsert({ where: { key }, update: data, create: { key, ...data } });
  return { ok: true };
}

export async function saveSite(input: unknown) {
  await requireSiteOwner();
  const data = siteSchema.parse(input);
  await prisma.siteSetting.upsert({ where: { id: "site" }, update: data, create: { id: "site", ...data } });
  return { ok: true };
}

export async function setEventPlan(functionId: string, input: unknown) {
  await requireSiteOwner();
  const { planKey, planUntil } = eventPlanSchema.parse(input);
  if (!DEFAULT_PLANS.some((p) => p.key === planKey)) throw errors.invalid("Unknown plan.");
  const r = await prisma.eventFunction.updateMany({
    where: { id: functionId },
    data: { planKey, planUntil: planUntil ? new Date(`${planUntil}T00:00:00.000Z`) : null, planRequest: null },
  });
  if (!r.count) throw errors.notFound("Event not found.");
  return { ok: true };
}

/** The organiser asks for another plan. Nothing changes until the site owner agrees. */
export async function requestPlan(access: Access, input: unknown) {
  requireSettings(access);
  const { planKey } = planRequestSchema.parse(input);
  if (!DEFAULT_PLANS.some((p) => p.key === planKey)) throw errors.invalid("Unknown plan.");
  await prisma.eventFunction.update({ where: { id: access.fn.id }, data: { planRequest: planKey === access.fn.planKey ? null : planKey } });
  return { ok: true };
}

export async function siteOverview() {
  await requireSiteOwner();
  const [plans, site, events] = await Promise.all([
    loadPlans(),
    getSite(),
    prisma.eventFunction.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 500,
      select: {
        id: true, name: true, hostName: true, eventDate: true, planKey: true, planUntil: true, planRequest: true,
        _count: { select: { guests: { where: { deletedAt: null } }, memberships: { where: { status: "APPROVED" } } } },
      },
    }),
  ]);
  return {
    plans,
    site,
    events: events
      .map((e) => ({
        id: e.id,
        name: e.name,
        hostName: e.hostName,
        eventDate: e.eventDate.toISOString().slice(0, 10),
        planKey: e.planKey,
        planUntil: e.planUntil?.toISOString().slice(0, 10) ?? "",
        planRequest: e.planRequest,
        guests: e._count.guests,
        members: e._count.memberships,
      }))
      .sort((a, b) => Number(!!b.planRequest) - Number(!!a.planRequest)),
  };
}
export type SiteOverview = Awaited<ReturnType<typeof siteOverview>>;
