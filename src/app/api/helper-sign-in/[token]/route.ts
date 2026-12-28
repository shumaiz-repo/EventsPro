import { route } from "@/lib/http";
import { HELPER_COOKIE, helperTryState } from "@/lib/services/helper-invites";

/** Public: tells only the browser that started the try whether its message arrived. */
export const GET = route<{ token: string }>(async (req, { token }) => ({ state: await helperTryState(token, req.cookies.get(HELPER_COOKIE)?.value) }));
