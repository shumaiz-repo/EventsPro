import type { FunctionEntitlement } from "@prisma/client";
import type { Tx } from "./db";
import { ApiError } from "./http";
import { DEFAULT_ENTITLEMENT } from "./presets";

// Entitlement limits are checked here and nowhere else. They never grant a permission;
// role checks live in access.ts.

export async function getEntitlement(db: Tx, functionId: string): Promise<FunctionEntitlement> {
  return db.functionEntitlement.upsert({
    where: { functionId },
    update: {},
    create: { functionId, ...DEFAULT_ENTITLEMENT },
  });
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

export async function assertCanExportCsv(db: Tx, functionId: string): Promise<void> {
  const ent = await getEntitlement(db, functionId);
  if (!ent.canExportCsv) throw limitError("CSV export is not enabled for this function.");
}
