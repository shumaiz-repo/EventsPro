import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { deleteGuest, getGuest, updateGuest } from "@/lib/services/guests";

export const GET = route<{ id: string }>(async (req, { id }) => ({
  guest: await getGuest(await requireAccess(requireFunctionId(req)), id),
}));

export const PATCH = route<{ id: string }>(async (req, { id }) => ({
  guest: await updateGuest(await requireAccess(requireFunctionId(req)), id, await readJson(req)),
}));

export const DELETE = route<{ id: string }>(async (req, { id }) =>
  deleteGuest(await requireAccess(requireFunctionId(req)), id),
);
