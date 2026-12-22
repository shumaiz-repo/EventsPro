import { requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { submitTemplates, templateStatuses } from "@/lib/services/whatsapp";

export const GET = route(async (req) => ({ templates: await templateStatuses(await requireAccess(requireFunctionId(req))) }));
export const POST = route(async (req) => ({ templates: await submitTemplates(await requireAccess(requireFunctionId(req))) }));
