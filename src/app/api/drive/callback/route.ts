import { NextResponse } from "next/server";
import { requireAccess, requireSettings } from "@/lib/access";
import { siteUrl } from "@/lib/address";
import { ApiError, route } from "@/lib/http";
import { DriveError, STATE_COOKIE, readState, saveToDrive, type DriveResult } from "@/lib/services/drive";

export const maxDuration = 60;

/** Google sends the organiser back here. */
export const GET = route(async (req) => {
  const q = req.nextUrl.searchParams;
  const state = readState(req.cookies.get(STATE_COOKIE)?.value, q.get("state"));
  const back = (path: string) => {
    const res = NextResponse.redirect(`${siteUrl()}${path}`, 303);
    res.cookies.set(STATE_COOKIE, "", { path: "/api/drive", maxAge: 0 });
    return res;
  };
  if (!state) return back("/?drive=expired");

  let result: DriveResult = "saved";
  try {
    // Checked again: the organiser may have signed out or lost access since pressing the button.
    const access = await requireAccess(state.functionId);
    requireSettings(access);
    if (access.user.id !== state.userId) throw new DriveError("expired");
    const code = q.get("code");
    if (!code) throw new DriveError(q.get("error") === "access_denied" ? "cancelled" : "failed", q.get("error")?.slice(0, 60));
    await saveToDrive(access, code);
  } catch (e) {
    if (e instanceof ApiError) return back("/");
    result = e instanceof DriveError ? e.result : "failed";
    if (result === "failed" || result === "off") console.error("Drive backup:", e instanceof Error ? e.message : "unknown");
  }
  return back(`/f/${state.functionId}/settings?tab=backup&drive=${result}`);
});
