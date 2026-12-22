import { randomBytes, timingSafeEqual } from "node:crypto";
import { siteUrl } from "../address";
import { prisma } from "../db";
import type { Access } from "../access";
import { open, seal } from "../secret-box";
import { buildBackup, XLSX_TYPE } from "./backup";

// Saves a backup in the organiser's own Google Drive. The organiser agrees on Google's page each time they
// press the button (Google asks only the first time). The access is used once and never stored.

/** Only files this app makes. It cannot see anything else in the Drive. */
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const FOLDER = "EventsPro backups";
const FOLDER_TYPE = "application/vnd.google-apps.folder";
const API = "https://www.googleapis.com/drive/v3/files";
export const STATE_COOKIE = "drive-state";
export const STATE_SECONDS = 600;

export const driveReady = () => !!process.env.AUTH_GOOGLE_ID && !!process.env.AUTH_GOOGLE_SECRET;
const redirectUri = () => `${siteUrl()}/api/drive/callback`;

/** What the settings page says afterwards. */
export type DriveResult = "saved" | "cancelled" | "expired" | "not-allowed" | "full" | "off" | "failed";
export class DriveError extends Error {
  constructor(public result: DriveResult, detail?: string) {
    super(detail ?? result);
  }
}

interface State {
  nonce: string;
  functionId: string;
  userId: string;
  until: number;
}

export function startDrive(access: Access) {
  const state: State = { nonce: randomBytes(24).toString("base64url"), functionId: access.fn.id, userId: access.user.id, until: Date.now() + STATE_SECONDS * 1000 };
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.AUTH_GOOGLE_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: SCOPE,
    state: state.nonce,
    access_type: "online",
    ...(access.user.email ? { login_hint: access.user.email } : {}),
  }).toString();
  return { url: url.toString(), cookie: seal(JSON.stringify(state)) };
}

/** Checks that Google's answer belongs to a backup this browser started. */
export function readState(cookie: string | undefined, nonce: string | null): State | null {
  if (!cookie || !nonce) return null;
  try {
    const s = JSON.parse(open(cookie)) as State;
    const a = Buffer.from(s.nonce);
    const b = Buffer.from(nonce);
    return s.until > Date.now() && a.length === b.length && timingSafeEqual(a, b) ? s : null;
  } catch {
    return null;
  }
}

async function google(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw new DriveError("failed", e instanceof Error ? e.message : "network");
  }
  if (res.ok) return res;
  const text = (await res.text().catch(() => "")).slice(0, 2000);
  if (text.includes("storageQuotaExceeded")) throw new DriveError("full");
  if (/accessNotConfigured|SERVICE_DISABLED/.test(text)) throw new DriveError("off", "The Google Drive API is not enabled in this site's Google Cloud project.");
  // Google's reason only. The full text can hold account details.
  throw new DriveError("failed", `Google answered ${res.status} ${/"(?:reason|error)":\s*"(\w+)"/.exec(text)?.[1] ?? ""}`);
}

async function accessToken(code: string): Promise<string> {
  const res = await google("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ code, client_id: process.env.AUTH_GOOGLE_ID!, client_secret: process.env.AUTH_GOOGLE_SECRET!, redirect_uri: redirectUri(), grant_type: "authorization_code" }),
  });
  const t = (await res.json()) as { access_token?: string; scope?: string };
  // People can untick the permission on Google's page and still continue.
  if (!t.access_token || !t.scope?.split(" ").includes(SCOPE)) throw new DriveError("not-allowed");
  return t.access_token;
}

async function backupFolder(auth: Record<string, string>): Promise<string> {
  const q = new URLSearchParams({ q: `name = '${FOLDER}' and mimeType = '${FOLDER_TYPE}' and trashed = false`, fields: "files(id)", pageSize: "1" });
  const found = (await (await google(`${API}?${q}`, { headers: auth })).json()) as { files?: { id: string }[] };
  if (found.files?.[0]) return found.files[0].id;
  const made = await google(`${API}?fields=id`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ name: FOLDER, mimeType: FOLDER_TYPE }) });
  return ((await made.json()) as { id: string }).id;
}

export async function saveToDrive(access: Access, code: string): Promise<void> {
  const [token, file] = await Promise.all([accessToken(code), buildBackup(access)]);
  const auth = { authorization: `Bearer ${token}` };
  const parent = await backupFolder(auth);
  const start = await google("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink", {
    method: "POST",
    headers: { ...auth, "content-type": "application/json; charset=UTF-8", "x-upload-content-type": XLSX_TYPE, "x-upload-content-length": String(file.body.byteLength) },
    body: JSON.stringify({ name: file.title, mimeType: XLSX_TYPE, parents: [parent] }),
  });
  const session = start.headers.get("location");
  if (!session || new URL(session).hostname !== "www.googleapis.com") throw new DriveError("failed", "No upload address");
  const done = (await (await google(session, { method: "PUT", headers: { "content-type": XLSX_TYPE }, body: new Uint8Array(file.body) })).json()) as { id?: string; webViewLink?: string };
  if (!done.id) throw new DriveError("failed", "No file made");
  await prisma.eventFunction.update({
    where: { id: access.fn.id },
    data: { driveBackupAt: new Date(), driveBackupBy: access.membership.displayName, driveBackupUrl: done.webViewLink?.startsWith("https://") ? done.webViewLink : null },
  });
}
