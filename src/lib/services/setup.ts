// Sub-functions, categories and locations of one function.
import { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { assertContributorCanWrite, requireSettings, type Access } from "../access";
import { assertCanAddSubFunction } from "../entitlements";
import { categoryKey, cleanName } from "../presets";
import {
  categoryCreateSchema,
  categoryMergeSchema,
  locationSchema,
  subFunctionSchema,
} from "../validation";
import { toDate } from "./functions";

const isUniqueError = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// ---------- Sub-functions ----------

export function listSubFunctions(access: Access) {
  return prisma.subFunction.findMany({
    where: { functionId: access.fn.id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}

function subFunctionData(d: Partial<ReturnType<typeof subFunctionSchema.parse>>) {
  const { date, ...rest } = d;
  return { ...rest, ...(date !== undefined ? { date: date ? toDate(date) : null } : {}) };
}

export async function createSubFunction(access: Access, input: unknown) {
  requireSettings(access);
  const data = subFunctionSchema.parse(input);
  const functionId = access.fn.id;
  try {
    return await prisma.$transaction(async (tx) => {
      await assertCanAddSubFunction(tx, functionId);
      if (data.isMain) {
        await tx.subFunction.updateMany({ where: { functionId }, data: { isMain: false } });
      }
      const count = await tx.subFunction.count({ where: { functionId } });
      return tx.subFunction.create({
        data: { ...subFunctionData(data), name: cleanName(data.name), functionId, sortOrder: data.sortOrder ?? count },
      });
    });
  } catch (e) {
    if (isUniqueError(e)) throw new ApiError(409, "EXISTS", "A sub-function with this name already exists.");
    throw e;
  }
}

async function getOwnSubFunction(access: Access, id: string) {
  const sf = await prisma.subFunction.findFirst({ where: { id, functionId: access.fn.id } });
  if (!sf) throw errors.notFound("Sub-function not found.");
  return sf;
}

export async function updateSubFunction(access: Access, id: string, input: unknown) {
  requireSettings(access);
  const sf = await getOwnSubFunction(access, id);
  const data = subFunctionSchema.partial().parse(input);
  if (data.isMain === false && sf.isMain) {
    throw errors.invalid("Make another sub-function Main first.");
  }
  try {
    return await prisma.$transaction(async (tx) => {
      if (data.isMain) {
        await tx.subFunction.updateMany({ where: { functionId: access.fn.id }, data: { isMain: false } });
      }
      return tx.subFunction.update({
        where: { id: sf.id },
        data: { ...subFunctionData(data), ...(data.name ? { name: cleanName(data.name) } : {}) },
      });
    });
  } catch (e) {
    if (isUniqueError(e)) throw new ApiError(409, "EXISTS", "A sub-function with this name already exists.");
    throw e;
  }
}

export async function deleteSubFunction(access: Access, id: string) {
  requireSettings(access);
  const sf = await getOwnSubFunction(access, id);
  if (sf.isMain) throw errors.invalid("The Main sub-function cannot be deleted. Make another one Main first.");
  await prisma.subFunction.delete({ where: { id: sf.id } });
  return { ok: true };
}

// ---------- Categories (shared by every member) ----------

export async function listCategories(access: Access) {
  const cats = await prisma.category.findMany({
    where: { functionId: access.fn.id },
    orderBy: { name: "asc" },
    include: { _count: { select: { guests: { where: { deletedAt: null } } } } },
  });
  return cats.map((c) => ({
    id: c.id,
    name: c.name,
    createdByMembershipId: c.createdByMembershipId,
    guestCount: c._count.guests,
  }));
}

/** Trimmed, case-insensitive dedupe: returns the existing category when the name matches. */
export async function createCategory(access: Access, input: unknown) {
  assertContributorCanWrite(access);
  const { name } = categoryCreateSchema.parse(input);
  const functionId = access.fn.id;
  const nameKey = categoryKey(name);
  const existing = await prisma.category.findUnique({ where: { functionId_nameKey: { functionId, nameKey } } });
  if (existing) return { category: existing, created: false };
  try {
    const category = await prisma.category.create({
      data: { functionId, name: cleanName(name), nameKey, createdByMembershipId: access.membership.id },
    });
    return { category, created: true };
  } catch (e) {
    if (!isUniqueError(e)) throw e;
    const category = await prisma.category.findUniqueOrThrow({
      where: { functionId_nameKey: { functionId, nameKey } },
    });
    return { category, created: false };
  }
}

export async function mergeCategories(access: Access, input: unknown) {
  requireSettings(access);
  const { sourceIds, targetId } = categoryMergeSchema.parse(input);
  const functionId = access.fn.id;
  const sources = [...new Set(sourceIds)].filter((id) => id !== targetId);
  if (!sources.length) throw errors.invalid("Pick at least one other category to merge.");
  const found = await prisma.category.count({ where: { functionId, id: { in: [...sources, targetId] } } });
  if (found !== sources.length + 1) throw errors.notFound("Category not found.");
  const moved = await prisma.$transaction(async (tx) => {
    const r = await tx.guest.updateMany({
      where: { functionId, categoryId: { in: sources } },
      data: { categoryId: targetId },
    });
    await tx.category.deleteMany({ where: { functionId, id: { in: sources } } });
    return r.count;
  });
  return { merged: sources.length, guestsMoved: moved };
}

// ---------- Locations ----------

export function listLocations(access: Access, includeHidden = false) {
  return prisma.location.findMany({
    where: { functionId: access.fn.id, ...(includeHidden ? {} : { isHidden: false }) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function createLocation(access: Access, input: unknown) {
  requireSettings(access);
  const data = locationSchema.parse(input);
  const functionId = access.fn.id;
  try {
    const count = await prisma.location.count({ where: { functionId } });
    return await prisma.location.create({
      data: { functionId, name: cleanName(data.name), isHidden: data.isHidden ?? false, sortOrder: data.sortOrder ?? count },
    });
  } catch (e) {
    if (isUniqueError(e)) throw new ApiError(409, "EXISTS", "This location already exists.");
    throw e;
  }
}

export async function updateLocation(access: Access, id: string, input: unknown) {
  requireSettings(access);
  const loc = await prisma.location.findFirst({ where: { id, functionId: access.fn.id } });
  if (!loc) throw errors.notFound("Location not found.");
  const data = locationSchema.partial().parse(input);
  try {
    return await prisma.location.update({
      where: { id: loc.id },
      data: { ...data, ...(data.name ? { name: cleanName(data.name) } : {}) },
    });
  } catch (e) {
    if (isUniqueError(e)) throw new ApiError(409, "EXISTS", "This location already exists.");
    throw e;
  }
}
