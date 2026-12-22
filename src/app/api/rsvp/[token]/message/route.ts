import { readJson, route } from "@/lib/http";
import { submitGuestMessage } from "@/lib/services/rsvp";

export const POST = route<{ token: string }>(async (req, { token }) => submitGuestMessage(token, await readJson(req)));
