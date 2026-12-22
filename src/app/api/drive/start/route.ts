import { NextResponse } from "next/server";
import { requireAccess, requireSettings } from "@/lib/access";
import { siteUrl } from "@/lib/address";
import { ApiError, requireFunctionId, route } from "@/lib/http";
import { STATE_COOKIE, STATE_SECONDS, driveReady, startDrive } from "@/lib/services/drive";

/** Sends the organiser to Google to allow one backup. A form post, so another site cannot start it. */
export const POST = route(async (req) => {
  const access = await requireAccess(requireFunctionId(req));
  requireSettings(access);
  if (!driveReady()) throw new ApiError(503, "DRIVE_OFF", "Google Drive is not set up on this site.");
  const { url, cookie } = startDrive(access);
  const res = NextResponse.redirect(url, 303);
  // "lax": the cookie must come along when Google sends the browser back.
  res.cookies.set(STATE_COOKIE, cookie, { httpOnly: true, secure: siteUrl().startsWith("https:"), sameSite: "lax", path: "/api/drive", maxAge: STATE_SECONDS });
  return res;
});
