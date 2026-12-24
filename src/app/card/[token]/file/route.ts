import { route } from "@/lib/http";
import { publicCardFile } from "@/lib/services/cards";

export const GET = route<{ token: string }>(async (_req, { token }) => publicCardFile(token));
