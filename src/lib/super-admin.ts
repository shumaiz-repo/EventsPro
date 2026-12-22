/** True when the email matches SUPER_ADMIN_EMAIL (case-insensitive). */
export function isSuperAdminEmail(email?: string | null): boolean {
  const admin = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  return !!admin && !!email && email.trim().toLowerCase() === admin;
}
