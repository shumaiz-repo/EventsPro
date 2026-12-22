import { readJson, route } from "@/lib/http";
import { saveSite } from "@/lib/services/plans";

export const PUT = route(async (req) => saveSite(await readJson(req)));
