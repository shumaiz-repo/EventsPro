import { prisma } from "./db";
import { errors } from "./http";
import { getSessionUserId } from "./session-id";
import { isSuperAdminEmail } from "./super-admin";

export { isSuperAdminEmail };

export interface CurrentUser {
  id: string;
  email: string | null;
  name: string | null;
  image: string | null;
  isSuperAdmin: boolean;
}

/** Loads the user from Postgres on every call; nothing about access is cached in the session. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const id = await getSessionUserId();
  if (!id) return null;
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return null;
  const isSuperAdmin = isSuperAdminEmail(user.email);
  if (user.isSuperAdmin !== isSuperAdmin) {
    await prisma.user.update({ where: { id }, data: { isSuperAdmin } });
  }
  return { id: user.id, email: user.email, name: user.name, image: user.image, isSuperAdmin };
}

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw errors.unauthorized();
  return user;
}

export function displayNameFor(user: Pick<CurrentUser, "name" | "email">): string {
  return user.name?.trim() || user.email?.split("@")[0] || "Member";
}
