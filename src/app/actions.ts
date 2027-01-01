"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthError, CredentialsSignin } from "next-auth";
import { devLoginEnabled, signIn, signOut } from "@/auth";
import { ApiError } from "@/lib/http";
import { requireUser } from "@/lib/session";
import { EMAIL_CODE_MESSAGES, cleanEmail, sendEmailCode, type EmailCodeProblem } from "@/lib/services/email-code";
import { HELPER_COOKIE, helperFunctionId, startHelperSignIn } from "@/lib/services/helper-invites";
import { joinWithToken } from "@/lib/services/members";

/** Only same-site paths, never "//evil.com". */
function safePath(p: FormDataEntryValue | null): string {
  const s = typeof p === "string" ? p : "/";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/";
}

export async function signInWithGoogle(formData: FormData) {
  await signIn("google", { redirectTo: safePath(formData.get("redirectTo")) });
}

export interface EmailCodeState {
  step: "email" | "code";
  email: string;
  error?: string;
  notice?: string;
}

/** One form in two steps: ask for a code, then sign in with it. */
export async function emailCodeAction(prev: EmailCodeState, formData: FormData): Promise<EmailCodeState> {
  const intent = formData.get("intent");
  const typed = String(formData.get("email") ?? "").slice(0, 254);
  if (intent === "change") return { step: "email", email: typed };

  if (intent !== "verify") {
    const problem = await sendEmailCode(typed);
    if (problem) return { step: prev.step, email: typed, error: EMAIL_CODE_MESSAGES[problem] };
    return { step: "code", email: cleanEmail(typed) ?? typed, notice: prev.step === "code" ? "We sent a new code. The old one no longer works." : undefined };
  }

  try {
    await signIn("email-code", { email: typed, code: String(formData.get("code") ?? ""), redirectTo: safePath(formData.get("redirectTo")) });
  } catch (e) {
    // A finished sign-in is also thrown: that is how Next.js opens the next page.
    if (!(e instanceof AuthError)) throw e;
    const problem = e instanceof CredentialsSignin ? (e.code as EmailCodeProblem) : "UNAVAILABLE";
    return { step: "code", email: typed, error: EMAIL_CODE_MESSAGES[problem] ?? EMAIL_CODE_MESSAGES.UNAVAILABLE };
  }
  return prev;
}

/** Starts a WhatsApp sign-in for an invited helper. The key stays in this browser. */
export async function helperStartAction(token: string): Promise<{ url?: string; error?: string }> {
  try {
    const { url, key } = await startHelperSignIn(String(token));
    (await cookies()).set(HELPER_COOKIE, key, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 3600 });
    return { url };
  } catch (e) {
    if (e instanceof ApiError) return { error: e.message };
    throw e;
  }
}

/** `linkKey` comes from the button in the WhatsApp answer. Without it, the key of this browser counts. */
export async function helperFinishAction(token: string, linkKey?: string): Promise<{ error: string }> {
  const jar = await cookies();
  const functionId = await helperFunctionId(String(token));
  try {
    await signIn("helper", { key: linkKey ?? jar.get(HELPER_COOKIE)?.value ?? "", redirect: false });
  } catch (e) {
    if (!(e instanceof AuthError)) throw e;
    return { error: "That did not work. Please tap the button and try again." };
  }
  jar.delete(HELPER_COOKIE);
  redirect(functionId ? `/f/${functionId}` : "/");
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
