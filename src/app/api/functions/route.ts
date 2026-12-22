import { readJson, route } from "@/lib/http";
import { requireUser } from "@/lib/session";
import { createFunction, listFunctionsForUser } from "@/lib/services/functions";

export const GET = route(async () => {
  const user = await requireUser();
  return { functions: await listFunctionsForUser(user) };
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const fn = await createFunction(user, await readJson(req));
  return { id: fn.id };
});
