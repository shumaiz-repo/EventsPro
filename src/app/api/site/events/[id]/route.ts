import { readJson, route } from "@/lib/http";
import { setEventPlan } from "@/lib/services/plans";

export const PATCH = route<{ id: string }>(async (req, { id }) => setEventPlan(id, await readJson(req)));
