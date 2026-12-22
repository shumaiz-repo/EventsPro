import { readJson, route } from "@/lib/http";
import { submitRsvp } from "@/lib/services/rsvp";

// Public: the secret token in the link stands for one guest.
export const POST = route<{ token: string }>(async (req, { token }) => submitRsvp(token, await readJson(req)));
