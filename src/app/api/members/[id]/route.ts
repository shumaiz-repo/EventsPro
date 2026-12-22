import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { updateMember } from "@/lib/services/members";

// Approve, block, change role or permission flags. Approval checks maxApprovedMembers.
export const PATCH = route<{ id: string }>(async (req, { id }) => ({
  member: await updateMember(await requireAccess(requireFunctionId(req)), id, await readJson(req)),
}));
