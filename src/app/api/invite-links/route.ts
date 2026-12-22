import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { createInviteLink, listInviteLinks } from "@/lib/services/members";

export const GET = route(async (req) => ({
  links: await listInviteLinks(await requireAccess(requireFunctionId(req))),
}));

export const POST = route(async (req) => ({
  link: await createInviteLink(await requireAccess(requireFunctionId(req)), await readJson(req)),
}));
