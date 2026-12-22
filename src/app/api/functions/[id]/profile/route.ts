import { readJson, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { getProfile, updateProfile } from "@/lib/services/functions";

export const GET = route<{ id: string }>(async (_req, { id }) => getProfile(await requireAccess(id)));

export const PUT = route<{ id: string }>(async (req, { id }) =>
  updateProfile(await requireAccess(id), await readJson(req)),
);
