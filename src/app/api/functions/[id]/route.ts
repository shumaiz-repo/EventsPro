import { readJson, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { updateFunction } from "@/lib/services/functions";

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
