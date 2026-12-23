import { readJson, route } from "@/lib/http";
import { decideCustomer } from "@/lib/services/customers";

export const PATCH = route<{ id: string }>(async (req, { id }) => decideCustomer(id, await readJson(req)));
