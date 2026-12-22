import { readJson, requireFunctionId, route } from "@/lib/http";
import { requireAccess } from "@/lib/access";
import { connectWhatsApp, disconnectWhatsApp } from "@/lib/services/whatsapp";

export const PUT = route(async (req) => connectWhatsApp(await requireAccess(requireFunctionId(req)), await readJson(req)));
export const DELETE = route(async (req) => disconnectWhatsApp(await requireAccess(requireFunctionId(req))));
