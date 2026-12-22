"use server";

import { redirect } from "next/navigation";
import { devLoginEnabled, signIn, signOut } from "@/auth";
import { ApiError } from "@/lib/http";
import { requireUser } from "@/lib/session";
import { joinWithToken } from "@/lib/services/members";

/** Only same-site paths, never "//evil.com". */
function safePath(p: FormDataEntryValue | null): string {
  const s = typeof p === "string" ? p : "/";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/";
}

export async function signInWithGoogle(formData: FormData) {
  await signIn("google", { redirectTo: safePath(formData.get("redirectTo")) });
}

export async function signInWithDev(formData: FormData) {
  if (!devLoginEnabled) throw new Error("Dev login is disabled.");
  await signIn("dev", {
    email: String(formData.get("email") ?? ""),
    name: String(formData.get("name") ?? ""),
    redirectTo: safePath(formData.get("redirectTo")),
  });
}

export async function signOutAction() {
  await signOut({ redirectTo: "/" });
}

export async function joinAction(formData: FormData) {
  const token = String(formData.get("token") ?? "");
  const user = await requireUser();
  let functionId: string;
  try {
    functionId = (await joinWithToken(user, token)).functionId;
  } catch (e) {
    if (e instanceof ApiError) redirect(`/join/${encodeURIComponent(token)}?error=${e.code}`);
    throw e;
  }
  redirect(`/f/${functionId}`);
}
