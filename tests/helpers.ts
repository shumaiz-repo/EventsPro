import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { sessionState } from "./session-state";

export const ADMIN_EMAIL = "admin@test.local";

export async function resetDb() {
  await prisma.$executeRawUnsafe(`TRUNCATE "User", "Function", "VerificationToken", "SitePlan", "SiteSetting" CASCADE`);
  sessionState.userId = null;
}

export async function makeUser(email: string, name = email.split("@")[0]) {
  return prisma.user.create({ data: { email, name } });
}

export function signInAs(user: { id: string } | null) {
  sessionState.userId = user?.id ?? null;
}

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

export async function call(
  handler: unknown,
  opts: { method?: string; url: string; body?: unknown; params?: Record<string, string>; form?: FormData },
) {
  const init: { method: string; body?: BodyInit; headers?: Record<string, string> } = { method: opts.method ?? "GET" };
  if (opts.form) init.body = opts.form;
  else if (opts.body !== undefined) {
    init.body = JSON.stringify(opts.body);
    init.headers = { "content-type": "application/json" };
  }
  const req = new NextRequest(new URL(opts.url, "http://localhost:3000"), init);
  const res = await (handler as Handler)(req, { params: Promise.resolve(opts.params ?? {}) });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

export const WEDDING = {
  name: "Demo Wedding",
  type: "WEDDING",
  eventDate: "2027-01-17",
  venueName: "Crescent Auditorium",
  venueCity: "Kozhikode",
  hostName: "Host",
};
