import { readJson, route } from "@/lib/http";
import { submitSelfAdd } from "@/lib/services/requests";

// Public: anyone with the link can send their details. They wait for approval.
export const POST = route<{ token: string }>(async (req, { token }) => submitSelfAdd(token, await readJson(req)));
