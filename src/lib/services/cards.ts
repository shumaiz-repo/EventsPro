import { prisma } from "../db";
import { errors } from "../http";
import { requireManager, type Access } from "../access";
import { siteUrl } from "../address";
import { cardLinkSchema } from "../validation";
import { newToken } from "./rsvp";

// Invitation cards for one event. A file is kept in the database and opened through a secret address,
// so guests need no account. The same address goes to every guest, so it never says who opened it.

export const MAX_CARD_BYTES = 4 * 1024 * 1024;
export const MAX_CARDS = 10;

const EXTENSION: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** Decided by the content, never by the name or by what the browser says. Only types that cannot run scripts. */
export function cardType(b: Uint8Array): string | null {
  const at = (i: number, s: string) => [...s].every((c, n) => b[i + n] === c.charCodeAt(0));
  if (at(0, "%PDF-")) return "application/pdf";
  if (b[0] === 0x89 && at(1, "PNG\r\n")) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
  return null;
}

const fields = { id: true, name: true, url: true, token: true, mime: true, size: true } as const;
type Row = { id: string; name: string; url: string | null; token: string; mime: string | null; size: number | null };

/** What goes in the message: the organiser's own link, or the page that shows the uploaded file. */
export const cardUrl = (c: Pick<Row, "url" | "token">) => c.url ?? `${siteUrl()}/card/${c.token}`;

const toDto = (c: Row) => ({
  id: c.id,
  name: c.name,
  kind: c.url ? ("LINK" as const) : c.mime === "application/pdf" ? ("PDF" as const) : ("IMAGE" as const),
  size: c.size,
  link: cardUrl(c),
  /** Same site, so the browser can attach the file. */
  file: c.url ? null : `/card/${c.token}/file`,
  fileName: c.url ? null : `${c.name.replace(/[^\p{L}\p{M}\p{N} _-]/gu, "").trim() || "card"}.${EXTENSION[c.mime!]}`,
  mime: c.mime,
});
export type CardDto = ReturnType<typeof toDto>;

/** Everyone on the team may choose a card. Only managers add or remove one. */
export async function listCards(access: Access): Promise<CardDto[]> {
  return (await prisma.inviteCard.findMany({ where: { functionId: access.fn.id }, select: fields, orderBy: { createdAt: "asc" } })).map(toDto);
}

export async function findCard(access: Access, id: string | null | undefined) {
  if (!id) return null;
  const c = await prisma.inviteCard.findFirst({ where: { id, functionId: access.fn.id }, select: fields });
  if (!c) throw errors.notFound("This card was removed. Choose another one.");
  return c;
}

async function assertRoom(access: Access) {
  requireManager(access);
  if ((await prisma.inviteCard.count({ where: { functionId: access.fn.id } })) >= MAX_CARDS) throw errors.invalid(`An event can have ${MAX_CARDS} cards. Remove one first.`);
}

export async function addCardLink(access: Access, input: unknown): Promise<CardDto> {
  await assertRoom(access);
  const { name, url } = cardLinkSchema.parse(input);
  return toDto(await prisma.inviteCard.create({ data: { functionId: access.fn.id, name, url, token: newToken(), createdByMembershipId: access.membership.id }, select: fields }));
}

export async function addCardFile(access: Access, form: FormData | null): Promise<CardDto> {
  await assertRoom(access);
  const file = form?.get("file");
  if (!file || typeof file === "string" || !file.size) throw errors.invalid("Choose a PDF or a picture.");
  if (file.size > MAX_CARD_BYTES) throw errors.invalid("The file is larger than 4 MB. Save a smaller copy and try again.");
  const data = new Uint8Array(await file.arrayBuffer());
  const mime = cardType(data);
  if (!mime) throw errors.invalid("Use a PDF, JPG, PNG or WebP file.");
  const typed = form?.get("name");
  const name = ((typeof typed === "string" && typed.trim()) || file.name.replace(/\.[^.]*$/, "").trim() || "Invitation card").slice(0, 80);
  return toDto(await prisma.inviteCard.create({ data: { functionId: access.fn.id, name, token: newToken(), mime, size: data.length, data, createdByMembershipId: access.membership.id }, select: fields }));
}

export async function removeCard(access: Access, id: string) {
  requireManager(access);
  const r = await prisma.inviteCard.deleteMany({ where: { id, functionId: access.fn.id } });
  if (!r.count) throw errors.notFound("Card not found.");
  return { ok: true };
}

// ---------- Public ----------

export async function publicCard(token: string) {
  const c = await prisma.inviteCard.findUnique({ where: { token }, select: { ...fields, function: { select: { name: true, hostName: true } } } });
  return c && !c.url ? { ...toDto(c), event: c.function.name, host: c.function.hostName } : null;
}

export async function publicCardFile(token: string): Promise<Response> {
  const c = await prisma.inviteCard.findUnique({ where: { token } });
  if (!c?.data || !c.mime) throw errors.notFound("This card is no longer available.");
  return new Response(new Uint8Array(c.data), {
    headers: {
      "content-type": c.mime,
      "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(toDto(c).fileName!)}`,
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
      "cache-control": "private, max-age=300",
    },
  });
}
