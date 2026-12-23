import { readJson, route } from "@/lib/http";
import { register } from "@/lib/services/customers";
import { requireUser } from "@/lib/session";

export const POST = route(async (req) => register(await requireUser(), await readJson(req)));
