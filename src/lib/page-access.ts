import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { requireAccess, type Access } from "./access";
import { ApiError } from "./http";
import { getCurrentUser } from "./session";

/** Access for a server page: signed out -> home, no membership -> 404, blocked -> "BLOCKED". */
export const getPageAccess = cache(async (functionId: string): Promise<Access | "BLOCKED"> => {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  try {
    return await requireAccess(functionId, { allowPending: true, user });
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.code === "BLOCKED") return "BLOCKED";
      notFound();
    }
    throw e;
  }
});

/** For pages inside a function: null while pending or blocked (the layout shows that screen). */
export async function approvedPageAccess(functionId: string): Promise<Access | null> {
  const a = await getPageAccess(functionId);
  if (a === "BLOCKED" || a.membership.status !== "APPROVED") return null;
  return a;
}
