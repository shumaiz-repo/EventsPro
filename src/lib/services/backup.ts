import ExcelJS from "exceljs";
import { prisma } from "../db";
import { requireSettings, type Access } from "../access";
import { safeFileName } from "../csv";
import { arrangementLabel, customQuestionsOf, describePreferences, type Preferences } from "../preferences";
import { VIA_LABEL, type InviteVia } from "../invite-status";
import { getFunctionType } from "../presets";
import { waNumber } from "../phone";
import { TEMPLATE_HEADERS } from "./import";

// Everything collected for one event in one Excel file. It is the organiser's own data, so every plan has it.
// Never add tokens, links with tokens or saved keys here: whoever gets the file could use them.

const RSVP = { PENDING: "No reply", YES: "Yes", NO: "No", MAYBE: "Maybe" } as const;
const PLAN = { DRAFT: "Draft", VERIFIED: "Verified", EXCLUDED: "Excluded" } as const;
const INVITE = { NOT_STARTED: "Not sent", MANUAL: "By phone or in person", SHARED: "Shared", SENDING: "Sending", SENT: "Sent", DELIVERED: "Delivered", READ: "Read", FAILED: "Failed" } as const;
const VIA: Record<string, string> = { WEB: "Invitation page", WHATSAPP: "WhatsApp", ORGANISER: "Entered by the team", SHARED: "Own WhatsApp", SMS: "SMS", CALL: "Phone call", IN_PERSON: "In person or card", OTHER: "Marked by hand" };
const TASK = { NEW: "To do", IN_PROGRESS: "In progress", ARRANGED: "Arranged", CANCELLED: "Not needed" } as const;
const ROLE = { SUPER_ADMIN: "Super Admin", OWNER: "Organiser", FUNCTION_MANAGER: "Function Manager", CONTRIBUTOR: "Contributor" } as const;
const MEMBER = { PENDING: "Waiting", APPROVED: "Approved", BLOCKED: "Blocked" } as const;
const REQUEST = { PENDING: "Waiting", APPROVED: "Added", DISMISSED: "Dismissed" } as const;

export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Cell = string | number | null | undefined;

/** Text stays text, so a guest called "=1+1" is never run as a formula. Excel refuses some characters and very long cells. */
const clean = (v: Cell) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").slice(0, 32_000) : (v ?? null));

function addSheet(wb: ExcelJS.Workbook, name: string, columns: [header: string, width: number][], rows: Cell[][]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map(([, width]) => ({ width }));
  ws.addRow(columns.map(([header]) => clean(header))).font = { bold: true };
  for (const r of rows) ws.addRow(r.map(clean));
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } };
  return ws;
}

/** "2027-01-14 18:30" in the event's time zone. */
export function localTime(d: Date | null | undefined, timeZone: string): string {
  if (!d) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

export async function buildBackup(access: Access) {
  requireSettings(access);
  const fn = access.fn;
  const where = { functionId: fn.id };
  const [subs, guests, arrangements, messages, checkIns, requests, members, profile, relatives, locations] = await Promise.all([
    prisma.subFunction.findMany({ where, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    prisma.guest.findMany({ where: { ...where, deletedAt: null }, include: { category: true, location: true, addedBy: { select: { displayName: true } }, subFunctions: true }, orderBy: [{ name: "asc" }, { id: "asc" }] }),
    prisma.arrangement.findMany({ where: { ...where, guest: { deletedAt: null } }, include: { guest: { select: { name: true, phoneRaw: true } }, assignee: { select: { displayName: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.guestMessage.findMany({ where: { ...where, guest: { deletedAt: null } }, include: { guest: { select: { name: true, phoneRaw: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.checkIn.findMany({ where: { ...where, undoneAt: null, guest: { deletedAt: null } }, include: { guest: { select: { name: true, phoneRaw: true } }, subFunction: { select: { name: true } }, membership: { select: { displayName: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.guestRequest.findMany({ where, orderBy: { createdAt: "asc" } }),
    prisma.membership.findMany({ where, include: { user: { select: { email: true, helperInvite: { select: { phoneE164: true } } } } }, orderBy: { createdAt: "asc" } }),
    prisma.functionProfile.findUnique({ where: { functionId: fn.id } }),
    prisma.functionRelative.findMany({ where, orderBy: { sortOrder: "asc" } }),
    prisma.location.findMany({ where }),
  ]);
  const at = (d: Date | null | undefined) => localTime(d, fn.timeZone);
  const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? "";
  const custom = customQuestionsOf(fn.customQuestions);
  const locationName = new Map(locations.map((l) => [l.id, l.name]));
  const now = new Date();

  const wb = new ExcelJS.Workbook();
  wb.creator = "EventsPro";
  wb.created = now;

  // The first columns are the import template's, so this file can be uploaded again on the Import page.
  const list = addSheet(
    wb,
    "Guests",
    [
      ...TEMPLATE_HEADERS.map((h): [string, number] => [h, h === "Name" || h === "Invited To" || h === "Notes" ? 32 : h === "Phone" || h === "WhatsApp" ? 20 : 14]),
      ["Plan status", 12], ["Special guest", 13], ["Invitation", 22], ["Invited at", 17],
      ["Reply", 10], ["Replied at", 17], ["Replied through", 20], ["People coming", 14], ["Gents coming", 13], ["Ladies coming", 13], ["Kids coming", 12],
      ...subs.map((s): [string, number] => [`Reply for ${s.name}`, 18]),
      ["Preferences", 50], ["Added by", 18], ["Added at", 17], ["Invited through", 20],
    ],
    guests.map((g) => {
      const invited = new Map(g.subFunctions.map((s) => [s.subFunctionId, s.rsvp]));
      return [
        g.name, g.phoneE164 || g.phoneRaw, waNumber(g), g.category?.name, g.location?.name, subs.filter((s) => invited.has(s.id)).map((s) => s.name).join("; "),
        g.expectedHeadcount, g.gentsCount, g.ladiesCount, g.kidsCount, g.notes,
        PLAN[g.planStatus], g.isSpecial ? "Yes" : "", INVITE[g.inviteStatus], at(g.invitedAt),
        RSVP[g.rsvpStatus], at(g.rsvpAt), g.rsvpVia ? (VIA[g.rsvpVia] ?? g.rsvpVia) : "", g.rsvpHeadcount, g.rsvpGents, g.rsvpLadies, g.rsvpKids,
        ...subs.map((s) => (invited.has(s.id) ? RSVP[invited.get(s.id)!] : "Not invited")),
        describePreferences((g.preferences ?? {}) as Preferences, custom).map((l) => `${l.label}: ${l.value}`).join("\n"),
        g.addedBy.displayName, at(g.createdAt), VIA_LABEL[g.invitedVia as InviteVia] ?? "",
      ];
    }),
  );
  for (const c of [2, 3]) list.getColumn(c).numFmt = "@";

  addSheet(wb, "Messages", [["Date", 17], ["Guest", 28], ["Phone", 20], ["Direction", 14], ["Through", 20], ["Message", 80], ["Status", 14], ["Card", 24]],
    messages.map((m) => [at(m.createdAt), m.guest.name, m.guest.phoneRaw, m.direction === "IN" ? "From guest" : "To guest", VIA[m.channel] ?? m.channel, m.body || (m.kind === "UNDO" ? "Set back to not invited" : m.kind === "INVITE" ? "Invited" : ""), m.status, m.cardName]));
  addSheet(wb, "Special guest tasks", [["Guest", 28], ["Phone", 20], ["To arrange", 26], ["Status", 14], ["Given to", 20], ["Team note", 40], ["Note to guest", 40], ["Created", 17]],
    arrangements.map((a) => [a.guest.name, a.guest.phoneRaw, arrangementLabel(a.type), TASK[a.status], a.assignee?.displayName, a.note, a.guestNote, at(a.createdAt)]));
  addSheet(wb, "Check-ins", [["Time", 17], ["Guest", 28], ["Phone", 20], ["For", 22], ["People", 10], ["Checked in by", 20]],
    checkIns.map((c) => [at(c.createdAt), c.guest.name, c.guest.phoneRaw, c.subFunction.name, c.count, c.membership.displayName]));
  addSheet(wb, "Add-yourself requests", [["Sent", 17], ["Name", 28], ["Phone", 20], ["Location", 18], ["People", 10], ["Gents", 10], ["Ladies", 10], ["Kids", 10], ["Notes", 40], ["Status", 12]],
    requests.map((r) => [at(r.createdAt), r.name, r.phoneRaw, r.locationId ? locationName.get(r.locationId) : "", r.headcount, r.gentsCount, r.ladiesCount, r.kidsCount, r.notes, REQUEST[r.status]]));
  addSheet(wb, "Sub-functions", [["Name", 26], ["Main", 8], ["Date", 12], ["Time", 10], ["Venue", 28], ["Address", 40], ["Map", 40], ["Notes", 40]],
    subs.map((s) => [s.name, s.isMain ? "Yes" : "", day(s.date), s.startTime, s.venueName, s.venueAddress, s.mapUrl, s.notes]));
  addSheet(wb, "Team", [["Name", 26], ["Email or WhatsApp", 32], ["Role", 18], ["Status", 12], ["Joined", 17]],
    members.map((m) => [m.displayName, m.user.email ?? m.user.helperInvite?.phoneE164, ROLE[m.role], MEMBER[m.status], at(m.createdAt)]));

  const contacts = Array.isArray(profile?.rsvpContacts) ? (profile.rsvpContacts as { name: string; phone: string }[]) : [];
  const extra = Object.entries((profile?.extra ?? {}) as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string" && !!e[1]);
  const event: [string, Cell][] = [
    ["Event", fn.name], ["Type", getFunctionType(fn.type)?.label ?? fn.type], ["Date", day(fn.eventDate)], ["Venue", fn.venueName], ["City", fn.venueCity],
    ["Host", fn.hostName], ["Host phone", fn.hostPhone], ["Notes", fn.notes], ["Reply by", day(fn.rsvpDeadline)], ["Time zone", fn.timeZone], ["Invitation text", fn.inviteText],
    ["Bride", profile?.brideName], ["Bride's father", profile?.brideFatherName], ["Bride's mother", profile?.brideMotherName], ["Bride's house", profile?.brideHouseName], ["Bride's place", profile?.bridePlace],
    ["Groom", profile?.groomName], ["Groom's father", profile?.groomFatherName], ["Groom's mother", profile?.groomMotherName], ["Groom's house", profile?.groomHouseName], ["Groom's place", profile?.groomPlace],
    ["Invitation note", profile?.invitationNote],
    ...extra,
    ...contacts.map((c): [string, Cell] => ["Contact for replies", `${c.name}, ${c.phone}`]),
    ...relatives.map((r): [string, Cell] => ["Relative", `${r.name}, ${r.relation} (${r.side.toLowerCase()})`]),
  ];
  addSheet(wb, "Event", [["Detail", 24], ["Value", 80]], [...event.filter(([, v]) => v), ["Guests in this file", guests.length], ["File made", `${at(now)} (${fn.timeZone})`]]);

  return {
    body: Buffer.from(await wb.xlsx.writeBuffer()),
    filename: `${safeFileName(fn.name)}-backup-${at(now).slice(0, 10)}.xlsx`,
    /** Shown in Google Drive, where any letters are fine. */
    title: `${fn.name} backup ${at(now).replace(":", ".")}.xlsx`,
  };
}
