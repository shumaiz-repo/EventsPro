import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import { prisma } from "../db";
import { ApiError, errors } from "../http";
import { assertContributorCanWrite, requireManager, type Access } from "../access";
import { duplicateMessage, sameNameMatch, type SameBy } from "../duplicates";
import { normalizePhone, numberColumns, waNumber } from "../phone";
import { assertCanAddGuests } from "../entitlements";
import { categoryKey, cleanName } from "../presets";
import { parseCsv, toCsv } from "../csv";
import type { BulkRow } from "@/lib/validation";
import { canEditGuest, computeHeadcount, guestInclude, minimalCard, seesNameOf, type MinimalCard } from "./guests";

export const TEMPLATE_HEADERS = [
  "Name", "Phone", "WhatsApp", "Category", "Location", "Invited To", "Headcount", "Gents", "Ladies", "Kids", "Notes",
] as const;
export const MAX_IMPORT_ROWS = 2000;
// Vercel refuses requests above 4.5 MB.
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

type Field = "name" | "phone" | "whatsapp" | "category" | "location" | "invitedTo" | "headcount" | "gents" | "ladies" | "kids" | "notes";

const HEADER_ALIASES: Record<string, Field> = {
  name: "name", fullname: "name", householdname: "name", fullnamehouseholdname: "name", guest: "name",
  phone: "phone", phonenumber: "phone", phoneno: "phone", mobile: "phone", mobilenumber: "phone", mobileno: "phone",
  calling: "phone", callingnumber: "phone", contact: "phone", contactnumber: "phone", contactno: "phone",
  whatsapp: "whatsapp", whatsappnumber: "whatsapp", whatsappno: "whatsapp",
  category: "category",
  location: "location", currentlocation: "location", place: "location",
  invitedto: "invitedTo", subfunctions: "invitedTo", functions: "invitedTo",
  headcount: "headcount", expectedheadcount: "headcount", count: "headcount",
  gents: "gents", men: "gents", ladies: "ladies", women: "ladies", kids: "kids", children: "kids",
  notes: "notes", note: "notes", remarks: "notes",
};

const COLUMN_LABEL: Record<Field, string> = {
  name: "Name", phone: "Phone", whatsapp: "WhatsApp", category: "Category", location: "Location", invitedTo: "Invited To",
  headcount: "Headcount", gents: "Gents", ladies: "Ladies", kids: "Kids", notes: "Notes",
};

// ---------- Template ----------

export async function buildTemplate(access: Access, format: "csv" | "xlsx") {
  const functionId = access.fn.id;
  const [subFunctions, categories, locations] = await Promise.all([
    prisma.subFunction.findMany({ where: { functionId }, orderBy: { sortOrder: "asc" } }),
    prisma.category.findMany({ where: { functionId }, orderBy: { name: "asc" } }),
    prisma.location.findMany({ where: { functionId, isHidden: false }, orderBy: { sortOrder: "asc" } }),
  ]);
  if (format === "csv") {
    return { body: toCsv([[...TEMPLATE_HEADERS]]), filename: "eventspro-guests-template.csv", contentType: "text/csv; charset=utf-8" };
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "EventsPro";
  const ws = wb.addWorksheet("Guests", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = TEMPLATE_HEADERS.map((h) => ({ header: h === "Name" ? `${h}*` : h, width: h === "Notes" ? 40 : h === "Name" || h === "Invited To" ? 32 : 16 }));
  ws.getRow(1).font = { bold: true };
  for (const c of [2, 3]) ws.getColumn(c).numFmt = "@"; // keep leading + and 0 in phone numbers

  const lists = wb.addWorksheet("Lists");
  lists.getCell("A1").value = "Categories";
  lists.getCell("B1").value = "Locations";
  lists.getCell("C1").value = "Sub-functions";
  categories.forEach((c, i) => (lists.getCell(i + 2, 1).value = c.name));
  locations.forEach((l, i) => (lists.getCell(i + 2, 2).value = l.name));
  subFunctions.forEach((s, i) => (lists.getCell(i + 2, 3).value = s.name));
  for (let r = 2; r <= MAX_IMPORT_ROWS + 1; r++) {
    if (categories.length) {
      ws.getCell(r, 4).dataValidation = {
        type: "list", allowBlank: true, showErrorMessage: false,
        formulae: [`Lists!$A$2:$A$${categories.length + 1}`],
      };
    }
    if (locations.length) {
      ws.getCell(r, 5).dataValidation = {
        type: "list", allowBlank: true, showErrorMessage: false,
        formulae: [`Lists!$B$2:$B$${locations.length + 1}`],
      };
    }
  }

  const info = wb.addWorksheet("Instructions");
  info.getColumn(1).width = 110;
  const main = subFunctions.find((s) => s.isMain)?.name ?? subFunctions[0]?.name ?? "";
  [
    `Guest list template for ${access.fn.name}`,
    "",
    "Fill the Guests sheet, one household per row. Only the name is required.",
    `Phone: the number you call. Leave it blank if you do not have it yet. Add the country code for numbers outside ${access.fn.defaultCountryCode}, e.g. +971 50 123 4567.`,
    "WhatsApp: fill this in only when it is a different number.",
    "Category: pick from the list, or type a new one (you can create it during import).",
    "Location: pick from the list; anything else becomes Other.",
    `Invited To: sub-function names separated by ; — leave blank for the Main one (${main}).`,
    "Headcount: number of people (default 1). Or fill Gents, Ladies and Kids instead; Headcount then becomes their total.",
    `Kids means under ${access.fn.kidsAgeLimit}.`,
    "",
    "Sub-function names for this function:",
    ...subFunctions.map((s) => `   ${s.name}${s.isMain ? "  (Main)" : ""}`),
  ].forEach((line, i) => (info.getCell(i + 1, 1).value = line));
  info.getRow(1).font = { bold: true, size: 14 };

  const body = Buffer.from(await wb.xlsx.writeBuffer());
  return {
    body,
    filename: "eventspro-guests-template.xlsx",
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
}

// ---------- Parse ----------

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return (cell.text ?? "").toString();
}

export async function parseUpload(fileName: string, buf: Buffer): Promise<string[][]> {
  if (buf.byteLength > MAX_IMPORT_BYTES) throw errors.invalid("The file is larger than 4 MB.");
  const name = fileName.toLowerCase();
  if (name.endsWith(".csv")) return parseCsv(buf.toString("utf8"));
  if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buf as unknown as ArrayBuffer);
    } catch {
      throw errors.invalid("This Excel file could not be read. Save it as .xlsx and try again.");
    }
    const ws = wb.getWorksheet("Guests") ?? wb.worksheets[0];
    if (!ws) return [];
    const rows: string[][] = [];
    const width = Math.max(ws.columnCount, TEMPLATE_HEADERS.length);
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals: string[] = [];
      for (let c = 1; c <= width; c++) vals.push(cellText(row.getCell(c)).trim());
      if (vals.some((v) => v !== "")) rows.push(vals);
    });
    return rows;
  }
  throw errors.invalid("Upload a .csv or .xlsx file.");
}

// ---------- Preview ----------

export type RowStatus = "READY" | "DUPLICATE" | "ERROR";

export interface PreviewRow {
  rowNumber: number; // spreadsheet row number (header = 1)
  status: RowStatus;
  errors: { column: string; message: string }[];
  name: string;
  phone: string;
  whatsapp: string; // "" when it is the calling number
  category: string | null;
  newCategory: boolean;
  location: string | null;
  invitedTo: string[];
  headcount: number;
  gents: number | null;
  ladies: number | null;
  kids: number | null;
  notes: string | null;
  duplicateOf: MinimalCard | null;
  /** Why it looks like the same person. */
  sameBy: SameBy | null;
  /** The saved guest, when they have no number yet and this row does. */
  addNumberTo: string | null;
  duplicateOfRow: number | null;
}

interface ResolvedRow extends PreviewRow {
  raw: string[];
  numbers: ReturnType<typeof numberColumns>;
  subFunctionIds: string[];
  categoryId: string | null;
  locationId: string | null;
}

function parseCount(v: string | undefined): number | null | "bad" {
  const s = (v ?? "").trim();
  if (!s) return null;
  if (!/^\d+$/.test(s)) return "bad";
  return Number(s);
}

type Numbers = { phoneMatchKey: string; waMatchKey: string | null };
const numberKeys = (n: Numbers) => [n.phoneMatchKey, n.waMatchKey].filter((k): k is string => !!k);

/** Finds the first person with the same number, or the same name and category. */
class PeopleIndex<T> {
  private byNumber = new Map<string, T>();
  private byName = new Map<string, { item: T; category: string | null; hasNumber: boolean }[]>();

  add(item: T, name: string, n: Numbers, category: string | null) {
    const keys = numberKeys(n);
    for (const k of keys) if (!this.byNumber.has(k)) this.byNumber.set(k, item);
    const who = name.toLowerCase();
    this.byName.set(who, [...(this.byName.get(who) ?? []), { item, category, hasNumber: keys.length > 0 }]);
  }

  find(name: string, n: Numbers, category: string | null, mayTell: (item: T) => boolean): { item: T; by: SameBy } | null {
    const keys = numberKeys(n);
    for (const k of keys) if (this.byNumber.has(k)) return { item: this.byNumber.get(k)!, by: "NUMBER" };
    const same = this.byName.get(name.toLowerCase())?.find((p) => {
      const match = sameNameMatch({ category, hasNumber: keys.length > 0 }, p);
      return match === "SURE" || (match === "MAYBE" && mayTell(p.item));
    });
    return same ? { item: same.item, by: "NAME" } : null;
  }
}

/** `bulk` holds what the review screen knows beyond the text columns, one entry per data row. */
async function resolveRows(access: Access, rows: string[][], bulk?: BulkRow[]): Promise<{ header: string[]; rows: ResolvedRow[] }> {
  if (rows.length === 0) throw errors.invalid("The file is empty.");
  const header = rows[0];
  const colOf: Partial<Record<Field, number>> = {};
  header.forEach((h, i) => {
    const key = HEADER_ALIASES[h.toLowerCase().replace(/[^a-z]/g, "")];
    if (key && colOf[key] === undefined) colOf[key] = i;
  });
  // A file with one number column headed "WhatsApp".
  if (colOf.phone === undefined && colOf.whatsapp !== undefined) {
    colOf.phone = colOf.whatsapp;
    delete colOf.whatsapp;
  }
  // The column has to be there, so a heading we do not know never drops everyone's number unnoticed.
  if (colOf.name === undefined || colOf.phone === undefined) {
    throw errors.invalid("The file needs Name and Phone columns (a phone can be left blank). Download the template to see the layout.");
  }
  const dataRows = rows.slice(1);
  if (dataRows.length > MAX_IMPORT_ROWS) throw errors.invalid(`The file has more than ${MAX_IMPORT_ROWS} rows.`);

  const functionId = access.fn.id;
  const [subFunctions, categories, locations] = await Promise.all([
    prisma.subFunction.findMany({ where: { functionId } }),
    prisma.category.findMany({ where: { functionId } }),
    prisma.location.findMany({ where: { functionId } }),
  ]);
  const sfById = new Map(subFunctions.map((s) => [s.id, s]));
  const sfByName = new Map(subFunctions.map((s) => [s.name.trim().toLowerCase(), s]));
  const main = subFunctions.find((s) => s.isMain) ?? subFunctions[0];
  const catByKey = new Map(categories.map((c) => [c.nameKey, c]));
  const locByName = new Map(locations.map((l) => [l.name.trim().toLowerCase(), l]));
  const otherLoc = locByName.get("other") ?? null;

  const resolved: ResolvedRow[] = dataRows.map((raw, idx) => {
    const get = (f: Field) => (colOf[f] === undefined ? "" : (raw[colOf[f]!] ?? "").trim());
    const errs: { column: string; message: string }[] = [];
    const err = (f: Field, message: string) => errs.push({ column: COLUMN_LABEL[f], message });

    const name = cleanName(get("name"));
    if (name.length < 2) err("name", "Name is required (at least 2 characters).");
    if (name.length > 120) err("name", "Name is longer than 120 characters.");

    const phoneRaw = get("phone");
    const phone = phoneRaw ? normalizePhone(phoneRaw, access.fn.defaultCountryCode) : null;
    if (phone && !phone.valid) err("phone", "Not a valid phone number.");
    const waRaw = get("whatsapp");
    const wa = waRaw ? normalizePhone(waRaw, access.fn.defaultCountryCode) : null;
    if (wa && !wa.valid) err("whatsapp", "Not a valid WhatsApp number.");
    const numbers = numberColumns(phone, wa);

    const invitedNames = get("invitedTo").split(/[;,\n]/).map((s) => s.trim()).filter(Boolean);
    const subFunctionIds: string[] = [];
    const invitedTo: string[] = [];
    if (bulk) {
      for (const id of new Set(bulk[idx].subFunctionIds)) {
        const sf = sfById.get(id);
        if (!sf) err("invitedTo", "Unknown sub-function.");
        else {
          subFunctionIds.push(sf.id);
          invitedTo.push(sf.name);
        }
      }
      if (!bulk[idx].subFunctionIds.length) err("invitedTo", "Choose at least one sub-function.");
    } else if (!invitedNames.length && main) {
      subFunctionIds.push(main.id);
      invitedTo.push(main.name);
    }
    for (const n of invitedNames) {
      const sf = sfByName.get(n.toLowerCase());
      if (!sf) err("invitedTo", `Unknown sub-function "${n}".`);
      else if (!subFunctionIds.includes(sf.id)) {
        subFunctionIds.push(sf.id);
        invitedTo.push(sf.name);
      }
    }

    const counts: Record<"headcount" | "gents" | "ladies" | "kids", number | null> = { headcount: null, gents: null, ladies: null, kids: null };
    for (const f of ["headcount", "gents", "ladies", "kids"] as const) {
      const v = parseCount(get(f));
      if (v === "bad") err(f, "Must be a whole number.");
      else counts[f] = v;
    }
    let hc = { expectedHeadcount: counts.headcount ?? 1, gentsCount: counts.gents, ladiesCount: counts.ladies, kidsCount: counts.kids };
    if (counts.headcount !== null && (counts.headcount < 1 || counts.headcount > 50)) err("headcount", "Headcount must be between 1 and 50.");
    try {
      hc = computeHeadcount(hc);
    } catch (e) {
      if (e instanceof ApiError) err("gents", e.message);
      else throw e;
    }

    const catName = cleanName(get("category"));
    const cat = catName ? catByKey.get(categoryKey(catName)) : undefined;
    const locName = get("location");
    const loc = locName ? (locByName.get(locName.toLowerCase()) ?? otherLoc) : null;
    const notes = get("notes").slice(0, 500) || null;

    return {
      rowNumber: idx + 2,
      status: errs.length ? "ERROR" : "READY",
      errors: errs,
      raw,
      name,
      phone: phoneRaw,
      whatsapp: numbers.waRaw ?? "",
      numbers,
      category: cat?.name ?? (catName || null),
      newCategory: !!catName && !cat,
      categoryId: cat?.id ?? null,
      location: loc?.name ?? null,
      locationId: loc?.id ?? null,
      invitedTo,
      subFunctionIds,
      headcount: hc.expectedHeadcount,
      gents: hc.gentsCount,
      ladies: hc.ladiesCount,
      kids: hc.kidsCount,
      notes,
      duplicateOf: null,
      sameBy: null,
      addNumberTo: null,
      duplicateOfRow: null,
    };
  });

  // Duplicates against the database, then against earlier rows in the same file.
  // Numbers are compared first, then the name together with the category (see src/lib/duplicates.ts).
  const saved = await prisma.guest.findMany({
    where: { functionId, deletedAt: null },
    select: { id: true, name: true, phoneMatchKey: true, waMatchKey: true, phoneE164: true, waE164: true, addedByMembershipId: true, category: { select: { nameKey: true } } },
    orderBy: { createdAt: "asc" },
  });
  const people = new PeopleIndex<(typeof saved)[number]>();
  for (const g of saved) people.add(g, g.name, g, g.category?.nameKey ?? null);
  const above = new PeopleIndex<ResolvedRow>();
  const matches = new Map<ResolvedRow, (typeof saved)[number]>();
  for (const r of resolved) {
    if (r.status === "ERROR") continue;
    const category = r.category ? categoryKey(r.category) : null;
    const inList = people.find(r.name, r.numbers, category, (g) => seesNameOf(access, g));
    const inFile = inList ? null : above.find(r.name, r.numbers, category, () => true);
    if (inList) {
      r.status = "DUPLICATE";
      r.sameBy = inList.by;
      matches.set(r, inList.item);
    } else if (inFile) {
      r.status = "DUPLICATE";
      r.sameBy = inFile.by;
      r.duplicateOfRow = inFile.item.rowNumber;
    } else above.add(r, r.name, r.numbers, category);
  }
  if (matches.size) {
    const cards = await prisma.guest.findMany({ where: { id: { in: [...new Set([...matches.values()].map((g) => g.id))] } }, include: guestInclude });
    const byId = new Map(cards.map((g) => [g.id, g]));
    for (const [r, { id }] of matches) {
      const g = byId.get(id)!;
      r.duplicateOf = minimalCard(g);
      if (!waNumber(g) && waNumber(r.numbers) && canEditGuest(access, g)) r.addNumberTo = g.id;
    }
  }
  return { header, rows: resolved };
}

function publicRow({ raw: _raw, numbers: _n, subFunctionIds: _s, categoryId: _c, locationId: _l, ...rest }: ResolvedRow): PreviewRow {
  return rest;
}

export async function previewImport(access: Access, rows: string[][]) {
  assertContributorCanWrite(access);
  const { rows: resolved } = await resolveRows(access, rows);
  const count = (s: RowStatus) => resolved.filter((r) => r.status === s).length;
  const unknownCategories = [
    ...new Map(resolved.filter((r) => r.newCategory && r.category).map((r) => [categoryKey(r.category!), r.category!])).values(),
  ];
  return {
    rows: resolved.map(publicRow),
    counts: { total: resolved.length, ready: count("READY"), duplicate: count("DUPLICATE"), error: count("ERROR") },
    unknownCategories,
  };
}

export interface CommitOptions {
  createUnknownCategories?: boolean;
  addAnywayRows?: number[];
}

const BULK_SOURCE = {
  CONTACTS: "Phone contacts",
  CONTACTS_FILE: "Contacts file",
  PASTE: "Pasted list",
  REQUESTS: "Added themselves",
  ASSISTANT: "Assistant",
} as const;

/** Review-screen rows in the same shape as a spreadsheet, so both go through the same checks. */
function bulkToRows(bulk: BulkRow[]): string[][] {
  const n = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
  return [
    [...TEMPLATE_HEADERS],
    ...bulk.map((r) => [r.name, r.phone, r.whatsapp, r.category, r.location, "", n(r.headcount), n(r.gents), n(r.ladies), n(r.kids), r.notes]),
  ];
}

export async function checkBulk(access: Access, bulk: BulkRow[]) {
  assertContributorCanWrite(access);
  const { rows } = await resolveRows(access, bulkToRows(bulk), bulk);
  return { rows: rows.map(publicRow) };
}

export async function commitBulk(access: Access, bulk: BulkRow[], source: keyof typeof BULK_SOURCE) {
  // Only managers see the requests, so only they can turn one into a guest.
  if (bulk.some((r) => r.requestIds.length)) requireManager(access);
  const addAnywayRows = bulk.flatMap((r, i) => (r.addAnyway ? [i + 2] : []));
  return commitImport(access, BULK_SOURCE[source], bulkToRows(bulk), { addAnywayRows }, bulk);
}

/** Re-checks every row on the server, then saves the chosen rows in one transaction. */
export async function commitImport(access: Access, fileName: string, rows: string[][], options: CommitOptions = {}, bulk?: BulkRow[]) {
  assertContributorCanWrite(access);
  const { header, rows: resolved } = await resolveRows(access, rows, bulk);
  const addAnyway = new Set(options.addAnywayRows ?? []);
  const toAdd = resolved.filter((r) => r.status === "READY" || (r.status === "DUPLICATE" && addAnyway.has(r.rowNumber)));
  const skipped = resolved.filter((r) => r.status === "DUPLICATE" && !addAnyway.has(r.rowNumber));
  const failed = resolved.filter((r) => r.status === "ERROR");
  const functionId = access.fn.id;

  await assertCanAddGuests(prisma, functionId, toAdd.length);

  const ids = new Map(toAdd.map((r) => [r.rowNumber, randomUUID()]));
  await prisma.$transaction(
    async (tx) => {
      if (options.createUnknownCategories) {
        const wanted = new Map<string, string>();
        for (const r of toAdd) if (r.newCategory && r.category) wanted.set(categoryKey(r.category), r.category);
        if (wanted.size) {
          await tx.category.createMany({
            data: [...wanted].map(([nameKey, name]) => ({ functionId, name, nameKey, createdByMembershipId: access.membership.id })),
            skipDuplicates: true,
          });
          const cats = await tx.category.findMany({ where: { functionId, nameKey: { in: [...wanted.keys()] } } });
          const byKey = new Map(cats.map((c) => [c.nameKey, c.id]));
          for (const r of toAdd) if (r.newCategory && r.category) r.categoryId = byKey.get(categoryKey(r.category)) ?? null;
        }
      }
      const batch = await tx.importBatch.create({
        data: {
          functionId,
          membershipId: access.membership.id,
          fileName: fileName.slice(0, 200),
          rowCount: resolved.length,
          addedCount: toAdd.length,
          skippedCount: skipped.length,
          errorCount: failed.length,
        },
      });
      if (!toAdd.length) return;
      const requestIds = bulk ? [...new Set(toAdd.flatMap((r) => bulk[r.rowNumber - 2].requestIds))] : [];
      if (requestIds.length) {
        const done = await tx.guestRequest.updateMany({
          where: { functionId, status: "PENDING", id: { in: requestIds } },
          data: { status: "APPROVED" },
        });
        if (done.count !== requestIds.length) {
          throw new ApiError(409, "REQUESTS_CHANGED", "Someone else has already handled some of these. Reload the page to see the latest.");
        }
      }
      // Rows added anyway point at the guest they duplicate (in the database or earlier in the file).
      await tx.guest.createMany({
        data: toAdd.map((r) => ({
          id: ids.get(r.rowNumber)!,
          functionId,
          name: r.name,
          ...r.numbers,
          categoryId: r.categoryId,
          locationId: r.locationId,
          expectedHeadcount: r.headcount,
          gentsCount: r.gents,
          ladiesCount: r.ladies,
          kidsCount: r.kids,
          notes: r.notes,
          addedByMembershipId: access.membership.id,
          importBatchId: batch.id,
          possibleDuplicateOfId: r.status === "DUPLICATE" ? (r.duplicateOf?.id ?? ids.get(r.duplicateOfRow!) ?? null) : null,
        })),
      });
      await tx.guestSubFunction.createMany({
        data: toAdd.flatMap((r) => r.subFunctionIds.map((subFunctionId) => ({ functionId, guestId: ids.get(r.rowNumber)!, subFunctionId }))),
      });
    },
    { timeout: 60_000, maxWait: 10_000 },
  );

  const problems = [...failed, ...skipped].sort((a, b) => a.rowNumber - b.rowNumber);
  const errorCsv = problems.length
    ? toCsv([
        [...header, "Problem"],
        ...problems.map((r) => [
          ...header.map((_, i) => r.raw[i] ?? ""),
          r.status === "ERROR"
            ? r.errors.map((e) => `${e.column}: ${e.message}`).join(" ")
            : r.duplicateOf
              ? duplicateMessage(r.duplicateOf, r.sameBy!)
              : r.sameBy === "NAME" ? `Same name and category as row ${r.duplicateOfRow}` : `Same number as row ${r.duplicateOfRow}`,
        ]),
      ])
    : null;

  return { added: toAdd.length, skipped: skipped.length, errors: failed.length, errorCsv, addedRows: toAdd.map((r) => r.rowNumber) };
}
