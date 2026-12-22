import { auth } from "@/auth";

/** The signed-in user's id from the Auth.js session, or null. Tests mock this module. */
export async function getSessionUserId(): Promise<string | null> {
  const session = await auth();
  return (session?.user as { id?: string } | undefined)?.id ?? null;
}
