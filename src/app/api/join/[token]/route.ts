import { route } from "@/lib/http";
import { requireUser } from "@/lib/session";
import { getInvitePreview, joinWithToken } from "@/lib/services/members";

export const GET = route<{ token: string }>(async (_req, { token }) => getInvitePreview(token));

export const POST = route<{ token: string }>(async (_req, { token }) =>
  joinWithToken(await requireUser(), token),
);
