import type { Tx } from "./db";
import { ApiError } from "./http";
import { FEATURES, FREE_PLAN, type Feature } from "./plans";
import { loadPlans } from "./services/plans";

// Plan limits are checked here and nowhere else. They never grant a permission;
// role checks live in access.ts.

export interface Entitlement {
  planKey: string;
  planName: string;
  /** null = unlimited */
  maxGuests: number | null;
  maxApprovedMembers: number;
  maxSubFunctions: number;
  features: Set<Feature>;
}

const today = () => new Date().toISOString().slice(0, 10);

/** The event's plan, with any limits the site owner set for this event only. */
export async function getEntitlement(db: Tx, functionId: string): Promise<Entitlement> {
  const [fn, own, plans] = await Promise.all([
    db.eventFunction.findUniqueOrThrow({ where: { id: functionId }, select: { planKey: true, planUntil: true } }),
    db.functionEntitlement.findUnique({ where: { functionId } }),
    loadPlans(db),
  ]);
  const ended = !!fn.planUntil && fn.planUntil.toISOString().slice(0, 10) < today();
  const free = plans.find((p) => p.key === FREE_PLAN)!;
  const plan = ended ? free : (plans.find((p) => p.key === fn.planKey) ?? free);
  return {
    planKey: plan.key,
    planName: plan.name,
    maxGuests: own?.maxGuests ?? plan.maxGuests,
    maxApprovedMembers: own?.maxApprovedMembers ?? plan.maxApprovedMembers,
    maxSubFunctions: own?.maxSubFunctions ?? plan.maxSubFunctions,
    features: new Set(plan.features),
  };
}

/** Only APPROVED memberships count toward maxApprovedMembers. */
export async function countApprovedMembers(db: Tx, functionId: string): Promise<number> {
  return db.membership.count({ where: { functionId, status: "APPROVED" } });
}

function limitError(message: string) {
  return new ApiError(403, "ENTITLEMENT_LIMIT", message);
}

export async function canApproveAnotherMember(db: Tx, functionId: string): Promise<boolean> {
  const ent = await getEntitlement(db, functionId);
  return (await countApprovedMembers(db, functionId)) < ent.maxApprovedMembers;
}

export async function assertCanApproveMember(db: Tx, functionId: string): Promise<void> {
  const ent = await getEntitlement(db, functionId);
  const count = await countApprovedMembers(db, functionId);
  if (count >= ent.maxApprovedMembers) {
    throw limitError(`This function allows ${ent.maxApprovedMembers} approved members.`);
  }
}

export async function assertCanAddSubFunction(db: Tx, functionId: string): Promise<void> {
  const ent = await getEntitlement(db, functionId);
  const count = await db.subFunction.count({ where: { functionId } });
  if (count >= ent.maxSubFunctions) {
    throw limitError(`This function allows ${ent.maxSubFunctions} sub-functions.`);
  }
}

/** Guests already on the list are never removed, even when a plan gets smaller. */
export async function assertCanAddGuests(db: Tx, functionId: string, adding: number): Promise<void> {
  if (!adding) return;
  const ent = await getEntitlement(db, functionId);
  if (ent.maxGuests === null) return;
  const count = await db.guest.count({ where: { functionId, deletedAt: null } });
  if (count + adding > ent.maxGuests) {
    const left = Math.max(0, ent.maxGuests - count);
    throw limitError(`The ${ent.planName} plan allows ${ent.maxGuests} guests, and ${left === 0 ? "the list is full" : `there is room for ${left} more`}. The organiser can ask for a bigger plan in Settings.`);
  }
}

export async function assertFeature(db: Tx, functionId: string, feature: Feature): Promise<void> {
  const ent = await getEntitlement(db, functionId);
  if (!ent.features.has(feature)) {
    throw new ApiError(403, "PLAN_FEATURE", `${FEATURES[feature].label} is not part of the ${ent.planName} plan.`);
  }
}

export const assertCanExportCsv = (db: Tx, functionId: string) => assertFeature(db, functionId, "EXPORT");
