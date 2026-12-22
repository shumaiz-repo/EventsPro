import { readJson, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { deleteFunction, updateFunction } from "@/lib/services/functions";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const { fn, membership, perms } = await requireAccess(id, { allowPending: true });
  return {
    function: fn,
    membership: { id: membership.id, role: membership.role, status: membership.status, displayName: membership.displayName },
    perms,
  };
});

export const PATCH = route<{ id: string }>(async (req, { id }) => {
  const access = await requireAccess(id);
  return { function: await updateFunction(access, await readJson(req)) };
});

export const DELETE = route<{ id: string }>(async (req, { id }) => {
  const access = await requireAccess(id);
  await deleteFunction(access, await readJson(req));
  return { deleted: true };
});
