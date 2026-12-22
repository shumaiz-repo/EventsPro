import { readJson, route } from "@/lib/http";
import { savePlan } from "@/lib/services/plans";

export const PUT = route<{ key: string }>(async (req, { key }) => savePlan(key, await readJson(req)));
