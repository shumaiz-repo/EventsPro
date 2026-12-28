import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { cleanPhoneInput } from "../phone";
import { DEFAULT_PLANS } from "../plans";
import { getFunctionType } from "../presets";
import { siteUrl } from "../address";
import { requireUser, type CurrentUser } from "../session";
import { customerDecisionSchema, registerSchema } from "../validation";

// A customer is someone who registered to run their own events. The site owner approves each one.
// Helpers who join an event by link are not customers.

export const getCustomer = (userId: string) => prisma.customer.findUnique({ where: { userId }, include: { subscription: true } });

export const countWaiting = () => prisma.customer.count({ where: { status: "PENDING" } });

/** Sends the registration, or sends it again with changes while it is waiting or was declined. */
export async function register(user: CurrentUser, input: unknown) {
  if (user.isSuperAdmin) throw errors.forbidden("You run this site, so you do not need to register.");
  if (!user.email) throw errors.forbidden("You are signed in with WhatsApp, which is only for helping with one event. Sign out, then continue with Google or your email.");
  const { acceptTerms: _, ...data } = registerSchema.parse(input);
  const fields = { ...data, phone: cleanPhoneInput(data.phone), status: "PENDING" as const, termsAcceptedAt: new Date() };
  const again = await prisma.customer.updateMany({ where: { userId: user.id, status: { in: ["PENDING", "DECLINED"] } }, data: { ...fields, decisionNote: null } });
  if (again.count) return { status: "PENDING" };
  try {
    await prisma.customer.create({ data: { ...fields, userId: user.id } });
  } catch (e) {
    if ((e as { code?: string })?.code === "P2002") throw new ApiError(409, "REGISTERED", "You are already registered.");
    throw e;
  }
  return { status: "PENDING" };
}

async function requireSiteOwner() {
  const user = await requireUser();
  if (!user.isSuperAdmin) throw errors.forbidden("Only the site owner can do this.");
}

/** Approve, decline, pause or change a customer. A new plan also applies to the events they created. */
export async function decideCustomer(id: string, input: unknown) {
  await requireSiteOwner();
  const { planKey, status, ...rest } = customerDecisionSchema.parse(input);
  if (!DEFAULT_PLANS.some((p) => p.key === planKey)) throw errors.invalid("Unknown plan.");
  await prisma.$transaction(async (tx) => {
    const c = await tx.customer.findUnique({ where: { id }, include: { subscription: true } });
    if (!c) throw errors.notFound("Customer not found.");
    await tx.customer.update({ where: { id }, data: { ...rest, status, ...(status !== c.status ? { decidedAt: new Date() } : {}) } });
    if (status !== "ACTIVE" || c.subscription?.planKey === planKey) return;
    await tx.subscription.upsert({ where: { customerId: id }, update: { planKey }, create: { customerId: id, planKey } });
    if (c.subscription) await tx.eventFunction.updateMany({ where: { createdByUserId: c.userId }, data: { planKey, planUntil: null, planRequest: null } });
  });
  return { ok: true };
}

/** The site owner sends this from their own WhatsApp. */
function messageFor(c: { name: string; status: string; decisionNote: string | null; email: string | null }) {
  const note = c.decisionNote ? `\n\n${c.decisionNote}` : "";
  if (c.status === "ACTIVE") return `Hello ${c.name}, your EventsPro account is approved. Sign in with ${c.email ?? "your Google account"} and create your event:\n${siteUrl()}${note}`;
  if (c.status === "DECLINED") return `Hello ${c.name}, we could not approve your EventsPro registration for now.${note}`;
  return `Hello ${c.name}, this is about your EventsPro registration.${note}`;
}

export async function listCustomers() {
  await requireSiteOwner();
  const rows = await prisma.customer.findMany({ include: { subscription: true, user: { select: { email: true } } }, orderBy: { createdAt: "desc" }, take: 500 });
  const events = await prisma.eventFunction.groupBy({ by: ["createdByUserId"], where: { createdByUserId: { in: rows.map((r) => r.userId) } }, _count: true });
  const order = { PENDING: 0, ACTIVE: 1, PAUSED: 2, DECLINED: 3 };
  return rows
    .map((c) => ({
      id: c.id, name: c.name, email: c.user.email, phone: c.phone, city: c.city,
      eventType: getFunctionType(c.eventType)?.label ?? c.eventType, expectedGuests: c.expectedGuests, message: c.message,
      status: c.status, planKey: c.subscription?.planKey ?? c.requestedPlan, maxEvents: c.maxEvents, decisionNote: c.decisionNote, adminNote: c.adminNote,
      registered: c.createdAt.toISOString().slice(0, 10), events: events.find((e) => e.createdByUserId === c.userId)?._count ?? 0,
      whatsAppUrl: `https://wa.me/${c.phone.replace(/\D/g, "")}?text=${encodeURIComponent(messageFor({ ...c, email: c.user.email }))}`,
    }))
    .sort((a, b) => order[a.status] - order[b.status]);
}
export type CustomerRow = Awaited<ReturnType<typeof listCustomers>>[number];
