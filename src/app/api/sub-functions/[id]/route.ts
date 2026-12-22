import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { deleteSubFunction, updateSubFunction } from "@/lib/services/setup";

export const PATCH = route<{ id: string }>(async (req, { id }) => ({
  subFunction: await updateSubFunction(await requireAccess(requireFunctionId(req)), id, await readJson(req)),
}));

export const DELETE = route<{ id: string }>(async (req, { id }) =>
  deleteSubFunction(await requireAccess(requireFunctionId(req)), id),
);
