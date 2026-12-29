import { createHmac, timingSafeEqual } from "node:crypto";
import type { InviteStatus, WhatsAppConnection } from "@prisma/client";
import { prisma } from "../db";
import { errors } from "../http";
import { requireSettings, type Access } from "../access";
import { assertFeature, getEntitlement } from "../entitlements";
import { normalizePhone, waNumber, waNumberIs } from "../phone";
import { open, seal } from "../secret-box";
import { whatsAppSchema, type MessageKind } from "../validation";
import { siteUrl } from "../address";
import { answerFromWhatsApp, newToken } from "./rsvp";
import { helperWrote, type HelperReply } from "./helper-invites";

// The official WhatsApp Business Platform (Meta Cloud API). Each event connects its own sender.

const GRAPH = "https://graph.facebook.com/v27.0";
export const TEMPLATE_LANGUAGE = "en";

/** An answer from Meta that the organiser should read. */
export class WhatsAppError extends Error {}

interface Conn {
  phoneNumberId: string;
  wabaId: string;
  token: string;
}

async function graph(token: string, path: string, body?: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${GRAPH}/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new WhatsAppError(body === undefined ? "WhatsApp did not answer. Try again." : "WhatsApp did not answer. It may still have gone out, so check before sending again.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error;
    const detail = String(e?.error_data?.details || e?.error_user_msg || e?.message || `error ${res.status}`).slice(0, 300);
    if (e?.code === 190) throw new WhatsAppError("WhatsApp did not accept the access token. It may have expired. Make a new one and save it in Settings.");
    throw new WhatsAppError(`WhatsApp said: ${detail}`);
  }
  return json;
}

// ---------- Templates ----------
// Meta must approve every message a business starts. These are the ones the app uses.

const TEMPLATES: Record<MessageKind, { name: string; category: "MARKETING" | "UTILITY"; text: string; buttons: string[]; link: string }> = {
  INVITE: {
    name: "eventspro_invite_v1", category: "MARKETING",
    text: "Hello {{1}}, you are invited to {{2}} on {{3}} at {{4}}. Please tap a reply below, or open your invitation to tell us more.",
    buttons: ["Yes, I will come", "Sorry, I can't come", "Not sure yet"], link: "Open invitation",
  },
  REMINDER: {
    name: "eventspro_reminder_v1", category: "MARKETING",
    text: "Hello {{1}}, we have not heard from you yet about {{2}} on {{3}} at {{4}}. Please let us know if you can come.",
    buttons: ["Yes, I will come", "Sorry, I can't come", "Not sure yet"], link: "Open invitation",
  },
  PASS: {
    name: "eventspro_pass_v1", category: "UTILITY",
    text: "Hello {{1}}, you confirmed that you are coming to {{2}} on {{3}} at {{4}}. Please show your entry pass at the entrance.",
    buttons: [], link: "Open entry pass",
  },
};

const BUTTON_ANSWER: Record<string, "YES" | "NO" | "MAYBE"> = { "yes, i will come": "YES", "sorry, i can't come": "NO", "not sure yet": "MAYBE" };
const TEXT_ANSWER: Record<string, "YES" | "NO" | "MAYBE"> = { yes: "YES", attending: "YES", no: "NO", "not attending": "NO", maybe: "MAYBE" };
const STOP_WORDS = new Set(["stop", "unsubscribe"]);
const START_WORDS = new Set(["start", "subscribe"]);
const plain = (s: string) => s.trim().toLowerCase().replace(/\u2019/g, "'").replace(/[.!]+$/, "");

export async function sendTemplate(conn: Conn, kind: MessageKind, to: string, v: { name: string; event: string; date: string; venue: string; token: string }): Promise<string> {
  const t = TEMPLATES[kind];
  // Meta refuses line breaks and long runs of spaces inside template values.
  const param = (s: string) => ({ type: "text", text: s.replace(/\s+/g, " ").trim().slice(0, 200) || "-" });
  const r = await graph(conn.token, `${conn.phoneNumberId}/messages`, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: t.name,
      language: { code: TEMPLATE_LANGUAGE },
      components: [
        { type: "body", parameters: [param(v.name), param(v.event), param(v.date), param(v.venue)] },
        { type: "button", sub_type: "url", index: String(t.buttons.length), parameters: [{ type: "text", text: v.token }] },
      ],
    },
  });
  return messageId(r);
}

export async function sendText(conn: Conn, to: string, body: string): Promise<string> {
  return messageId(await graph(conn.token, `${conn.phoneNumberId}/messages`, { messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body } }));
}

/** Tells a helper that their code arrived. They can go on without it, so a failure here stops nothing. */
async function answerHelper(to: string, { functionId, body, button }: HelperReply) {
  try {
    const conn = await openConnection(functionId);
    if (!conn) return;
    if (!button) return void (await sendText(conn, to, body));
    await graph(conn.token, `${conn.phoneNumberId}/messages`, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "interactive",
      interactive: { type: "cta_url", body: { text: body }, action: { name: "cta_url", parameters: { display_text: button.text, url: button.url } } },
    });
  } catch (e) {
    console.error("The answer to a helper was not sent:", e instanceof Error ? e.message : e);
  }
}

function messageId(r: any): string {
  const id = r?.messages?.[0]?.id;
  if (typeof id !== "string") throw new WhatsAppError("WhatsApp gave an answer we did not understand.");
  return id;
}

// ---------- Connection (organiser's settings) ----------

export async function openConnection(functionId: string): Promise<Conn | null> {
  const c = await prisma.whatsAppConnection.findUnique({ where: { functionId } });
  return c && { phoneNumberId: c.phoneNumberId, wabaId: c.wabaId, token: unseal(c.tokenBox) };
}

function unseal(box: string): string {
  try {
    return open(box);
  } catch {
    throw errors.invalid("The saved WhatsApp keys can no longer be read. Enter them again in Settings.");
  }
}

const isPublicSite = () => /^https:\/\//.test(siteUrl()) && !/\/\/(localhost|127\.)/.test(siteUrl());

/** Never includes the access token or the app secret. */
export async function getWhatsAppSettings(access: Access) {
  requireSettings(access);
  const c = await prisma.whatsAppConnection.findUnique({ where: { functionId: access.fn.id } });
  return {
    publicSite: isPublicSite(),
    connection: c && {
      phoneNumberId: c.phoneNumberId,
      wabaId: c.wabaId,
      displayNumber: c.displayNumber,
      verifiedName: c.verifiedName,
      webhookUrl: `${siteUrl()}/api/whatsapp/webhook/${c.id}`,
      verifyToken: c.verifyToken,
      webhookSeenAt: c.webhookSeenAt?.toISOString() ?? null,
    },
  };
}
export type WhatsAppSettingsDto = Awaited<ReturnType<typeof getWhatsAppSettings>>;

/** Checks the details with Meta before saving them. */
export async function connectWhatsApp(access: Access, input: unknown) {
  requireSettings(access);
  await assertFeature(prisma, access.fn.id, "WHATSAPP_SENDER");
  const data = whatsAppSchema.parse(input);
  const old = await prisma.whatsAppConnection.findUnique({ where: { functionId: access.fn.id } });
  const token = data.token || (old && unseal(old.tokenBox));
  const appSecret = data.appSecret || (old && unseal(old.appSecretBox));
  if (!token) throw errors.invalid("Enter the access token.");
  if (!appSecret) throw errors.invalid("Enter the app secret.");
  let number: any;
  try {
    number = await graph(token, `${data.phoneNumberId}?fields=display_phone_number,verified_name`);
    // Lets Meta pass guests' replies on to this app.
    await graph(token, `${data.wabaId}/subscribed_apps`, {});
  } catch (e) {
    if (e instanceof WhatsAppError) throw errors.invalid(e.message);
    throw e;
  }
  const saved = {
    phoneNumberId: data.phoneNumberId,
    wabaId: data.wabaId,
    displayNumber: number?.display_phone_number ?? null,
    verifiedName: number?.verified_name ?? null,
    tokenBox: seal(token),
    appSecretBox: seal(appSecret),
  };
  await prisma.whatsAppConnection.upsert({ where: { functionId: access.fn.id }, update: saved, create: { functionId: access.fn.id, verifyToken: newToken(), ...saved } });
  return { ok: true };
}

export async function disconnectWhatsApp(access: Access) {
  requireSettings(access);
  await prisma.whatsAppConnection.deleteMany({ where: { functionId: access.fn.id } });
  return { ok: true };
}

async function requireConnection(access: Access): Promise<Conn> {
  requireSettings(access);
  await assertFeature(prisma, access.fn.id, "WHATSAPP_SENDER");
  const conn = await openConnection(access.fn.id);
  if (!conn) throw errors.invalid("Connect a WhatsApp sender first.");
  return conn;
}

export type TemplateStatus = { kind: MessageKind; name: string; text: string; status: string; reason?: string };

export async function templateStatuses(access: Access): Promise<TemplateStatus[]> {
  const conn = await requireConnection(access);
  try {
    return await Promise.all(
      (Object.keys(TEMPLATES) as MessageKind[]).map(async (kind) => {
        const t = TEMPLATES[kind];
        const r = await graph(conn.token, `${conn.wabaId}/message_templates?fields=name,status,language,rejected_reason&name=${t.name}`);
        const hit = (r?.data ?? []).find((x: any) => x.name === t.name && x.language === TEMPLATE_LANGUAGE);
        return { kind, name: t.name, text: t.text, status: hit?.status ?? "MISSING", reason: hit?.rejected_reason && hit.rejected_reason !== "NONE" ? hit.rejected_reason : undefined };
      }),
    );
  } catch (e) {
    if (e instanceof WhatsAppError) throw errors.invalid(e.message);
    throw e;
  }
}

/** Sends the missing messages to Meta for approval. */
export async function submitTemplates(access: Access) {
  const conn = await requireConnection(access);
  if (!isPublicSite()) throw errors.invalid("Put EventsPro online with an https address first. The messages contain a link that guests must be able to open.");
  const now = await templateStatuses(access);
  try {
    for (const s of now.filter((x) => x.status === "MISSING")) {
      const t = TEMPLATES[s.kind];
      await graph(conn.token, `${conn.wabaId}/message_templates`, {
        name: t.name,
        language: TEMPLATE_LANGUAGE,
        category: t.category,
        parameter_format: "positional",
        components: [
          { type: "BODY", text: t.text, example: { body_text: [["Sara", "Anna and Omar's wedding", "17 January 2027", "Rose Hall, Dubai"]] } },
          {
            type: "BUTTONS",
            buttons: [
              ...t.buttons.map((text) => ({ type: "QUICK_REPLY", text })),
              { type: "URL", text: t.link, url: `${siteUrl()}/rsvp/{{1}}`, example: [`${siteUrl()}/rsvp/example`] },
            ],
          },
        ],
      });
    }
  } catch (e) {
    if (e instanceof WhatsAppError) throw errors.invalid(e.message);
    throw e;
  }
  return templateStatuses(access);
}

// ---------- Webhook (Meta calls this) ----------

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Meta's one-time check when the organiser saves the webhook address. */
export async function verifyWebhook(id: string, sp: URLSearchParams): Promise<string | null> {
  const c = await prisma.whatsAppConnection.findUnique({ where: { id } });
  const challenge = sp.get("hub.challenge");
  if (!c || !challenge || sp.get("hub.mode") !== "subscribe" || !same(sp.get("hub.verify_token") ?? "", c.verifyToken)) return null;
  return challenge;
}

/** False when the signature is wrong. */
export async function receiveWebhook(id: string, raw: string, signature: string | null): Promise<boolean> {
  const c = await prisma.whatsAppConnection.findUnique({ where: { id } });
  if (!c) return false;
  const secret = open(c.appSecretBox);
  if (!same(signature ?? "", `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`)) return false;
  await prisma.whatsAppConnection.update({ where: { id }, data: { webhookSeenAt: new Date() } });

  const payload = JSON.parse(raw);
  for (const entry of payload?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      if (change?.field !== "messages") continue;
      const numberId = String(change.value?.metadata?.phone_number_id ?? "");
      const events = await eventsFor(c, numberId, secret);
      if (!events.length) continue;
      for (const s of change.value?.statuses ?? []) await onStatus(events, s);
      for (const m of change.value?.messages ?? []) await onMessage(events, m);
    }
  }
  return true;
}

/**
 * Several events can share one sender, but Meta only calls one address per app. The app secret must match
 * as well, so nobody can reach another organiser's event by typing in their number.
 */
async function eventsFor(c: WhatsAppConnection, numberId: string, secret: string): Promise<string[]> {
  const rows = await prisma.whatsAppConnection.findMany({ where: { phoneNumberId: numberId } });
  return rows
    .filter((r) => {
      if (r.id === c.id) return true;
      try {
        return same(open(r.appSecretBox), secret);
      } catch {
        return false;
      }
    })
    .map((r) => r.functionId);
}

const RANK: Record<string, number> = { SENT: 1, DELIVERED: 2, READ: 3 };

async function onStatus(events: string[], s: any) {
  const status = String(s?.status ?? "").toUpperCase();
  const msg = s?.id ? await prisma.guestMessage.findUnique({ where: { waMessageId: String(s.id) } }) : null;
  if (!msg || !events.includes(msg.functionId)) return;
  if (status !== "FAILED" && !(RANK[status] > (RANK[msg.status ?? ""] ?? 0))) return; // updates can arrive out of order
  if (status === "FAILED" && RANK[msg.status ?? ""] >= 2) return;
  const err = s.errors?.[0];
  await prisma.guestMessage.update({
    where: { id: msg.id },
    data: { status, ...(status === "FAILED" ? { error: String(err?.error_data?.details || err?.title || "Not delivered").slice(0, 300) } : {}) },
  });
  if (msg.kind === "INVITE") await prisma.guest.update({ where: { id: msg.guestId }, data: { inviteStatus: status as InviteStatus } });
}

async function onMessage(events: string[], m: any) {
  if (!m?.id) return;
  const from = m.from ? normalizePhone(`+${m.from}`) : null;
  const helper = from?.valid && m.type === "text" ? await helperWrote(events, from.e164, String(m.text?.body ?? "")) : null;
  if (helper) {
    if (helper.reply) await answerHelper(String(m.from), helper.reply);
    return;
  }
  // First the message they replied to, then the last guest we wrote to on this number.
  const quoted = m.context?.id ? await prisma.guestMessage.findUnique({ where: { waMessageId: String(m.context.id) }, include: { guest: true } }) : null;
  let guest = quoted && events.includes(quoted.functionId) && !quoted.guest.deletedAt ? quoted.guest : null;
  if (!guest && from?.valid) {
    const last = await prisma.guestMessage.findFirst({
      where: { functionId: { in: events }, direction: "OUT", channel: "WHATSAPP", guest: { ...waNumberIs(from.e164), deletedAt: null } },
      orderBy: { createdAt: "desc" },
      include: { guest: true },
    });
    guest = last?.guest ?? null;
  }
  if (!guest) return; // not one of this event's guests

  const button: string | undefined = m.button?.text ?? m.interactive?.button_reply?.title;
  const body = String(button ?? m.text?.body ?? m.image?.caption ?? `[${m.type ?? "message"}]`).slice(0, 2000);
  try {
    await prisma.guestMessage.create({
      data: { functionId: guest.functionId, guestId: guest.id, direction: "IN", kind: button ? "REPLY" : "MESSAGE", channel: "WHATSAPP", body, waMessageId: String(m.id) },
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return; // Meta sends the same event again when we are slow
    throw e;
  }

  const said = plain(body);
  if (STOP_WORDS.has(said) || START_WORDS.has(said)) {
    // The person asked, not one household on one list, so it counts for every event on this sender.
    await prisma.guest.updateMany({ where: { functionId: { in: events }, ...waNumberIs(waNumber(guest)) }, data: { waOptOut: STOP_WORDS.has(said) } });
    return;
  }
  const answer = button ? BUTTON_ANSWER[said] : guest.rsvpStatus === "PENDING" ? TEXT_ANSWER[said] : undefined;
  if (answer) await answerFromWhatsApp(guest.id, answer);
}

export async function senderReady(functionId: string): Promise<boolean> {
  const [ent, c] = await Promise.all([getEntitlement(prisma, functionId), prisma.whatsAppConnection.count({ where: { functionId } })]);
  return c > 0 && ent.features.has("WHATSAPP_SENDER");
}
