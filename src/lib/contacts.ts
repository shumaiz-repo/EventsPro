// Reads names and phone numbers out of a contacts file (.vcf) or a pasted list.
// Runs in the browser: only the people someone picks are sent to the server.

export interface ParsedContact {
  name: string;
  phones: string[];
  headcount: number | null;
  gents: number | null;
  ladies: number | null;
  kids: number | null;
}

const contact = (name: string, phones: string[], extra: Partial<ParsedContact> = {}): ParsedContact => ({
  name,
  phones,
  headcount: null,
  gents: null,
  ladies: null,
  kids: null,
  ...extra,
});

const digitsOf = (s: string) => s.replace(/\D/g, "");

export function uniquePhones(phones: string[]): string[] {
  const seen = new Set<string>();
  return phones
    .map((p) => p.trim())
    .filter((p) => {
      const d = digitsOf(p);
      if (d.length < 5 || seen.has(d)) return false;
      seen.add(d);
      return true;
    });
}

// ---------- vCard 2.1, 3.0 and 4.0 ----------

function decodeQuotedPrintable(s: string): string {
  const bytes: number[] = [];
  const enc = new TextEncoder();
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(...enc.encode(s[i]));
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

const unescapeText = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([,;:\\])/g, "$1");
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

export function parseVcf(text: string): ParsedContact[] {
  const lines: string[] = [];
  let softBreak = false;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/)) {
    if (softBreak) {
      // Quoted-printable values continue on the next line after a trailing "=".
      lines[lines.length - 1] = lines[lines.length - 1].slice(0, -1) + line;
    } else if (/^[ \t]/.test(line) && lines.length) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
    const last = lines[lines.length - 1];
    softBreak = last.endsWith("=") && /^[^:]*QUOTED-PRINTABLE[^:]*:/i.test(last);
  }

  const out: ParsedContact[] = [];
  let card: { fn: string; n: string; org: string; phones: string[] } | null = null;
  for (const line of lines) {
    const m = /^((?:[^":]|"[^"]*")*):(.*)$/.exec(line);
    if (!m) continue;
    const [prop, ...params] = m[1].split(";");
    const key = prop.replace(/^[^.]*\./, "").trim().toUpperCase(); // "item1.TEL" -> "TEL"
    const value = /QUOTED-PRINTABLE/i.test(params.join(";")) ? decodeQuotedPrintable(m[2]) : m[2];

    if (key === "BEGIN" && /^vcard$/i.test(value.trim())) card = { fn: "", n: "", org: "", phones: [] };
    else if (!card) continue;
    else if (key === "FN" && !card.fn) card.fn = tidy(unescapeText(value));
    else if (key === "N" && !card.n) {
      const [last = "", first = "", middle = "", prefix = "", suffix = ""] = value.split(/(?<!\\);/).map(unescapeText);
      card.n = tidy([prefix, first, middle, last, suffix].join(" "));
    } else if (key === "ORG" && !card.org) card.org = tidy(unescapeText(value.replace(/(?<!\\);/g, " ")));
    else if (key === "TEL") card.phones.push(value.replace(/^tel:/i, "").replace(/;.*$/, ""));
    else if (key === "END") {
      const name = card.fn || card.n || card.org;
      const phones = uniquePhones(card.phones);
      if (name || phones.length) out.push(contact(name.slice(0, 120), phones));
      card = null;
    }
  }
  return out;
}

// ---------- Pasted list ----------

const COUNT_WORD = "(?:people|persons?|pax|nos?|members?|heads?)";

/** "[17/01/27, 10:15] Ali: ..." and "17/01/2027, 10:15 am - Ali: ..." from copied WhatsApp messages. */
const WHATSAPP_PREFIX =
  /^\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?\]?\s*(?:-\s*)?(?:[^:]{1,60}:\s*)?/i;

/** A short number next to a phone number is a headcount: "9847012345 5" or "5 9847012345". */
function splitCount(match: string): { phone: string; count: number | null } {
  const tail = /^(.*\d)[\s-]+(\d{1,2})$/.exec(match);
  if (tail) {
    const international = /^(\+|00)/.test(tail[1]);
    const before = digitsOf(tail[1]).replace(/^00/, "").length;
    if (before >= (international ? 11 : 10)) return { phone: tail[1], count: Number(tail[2]) };
  }
  const head = /^\((\d{1,2})\)\s*(\d.*)$/.exec(match) ?? /^([2-689])\s+(\d.*)$/.exec(match);
  if (head && digitsOf(head[2]).length >= 10) return { phone: head[2], count: Number(head[1]) };
  return { phone: match, count: null };
}

function parseLine(raw: string): ParsedContact {
  let rest = raw.replace(/^\s*(?:[-*•·▪]+|\d{1,3}[.)](?!\d))\s*/, "");
  const phones: string[] = [];
  let headcount: number | null = null;

  rest = rest.replace(/(?:\+|\b00)?\(?\d[\d\s().-]{5,}\d/g, (m) => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(m)) return m;
    const found = digitsOf(m).length > 15 ? m.split(/\s+/).map((p) => ({ phone: p, count: null })) : [splitCount(m.trim())];
    const usable = found.filter((f) => digitsOf(f.phone).length >= 7);
    if (!usable.length) return m;
    for (const f of usable) {
      phones.push(f.phone);
      headcount ??= f.count;
    }
    return " | ";
  });

  const take = (re: RegExp): number | null => {
    const m = re.exec(rest);
    if (!m || Number(m[1]) > 50) return null;
    rest = rest.replace(m[0], " | ");
    return Number(m[1]);
  };
  const gents = take(/(?<!\d)(\d{1,2})\s*(?:gents?|men|males?)\b/i);
  const ladies = take(/(?<!\d)(\d{1,2})\s*(?:ladies|lady|women|females?)\b/i);
  const kids = take(/(?<!\d)(\d{1,2})\s*(?:kids?|children|child)\b/i);
  const typed =
    take(new RegExp(`(?<!\\d)(\\d{1,2})\\s*${COUNT_WORD}\\b\\.?`, "i")) ??
    take(/\(\s*(\d{1,2})\s*\)/) ??
    take(/(?:^|[\s|:=,x×–-])(\d{1,2})[\s|]*$/i);
  if (typed) headcount = typed;

  const name = tidy(
    rest
      .replace(/\(\s*\|?\s*\)/g, " ")
      .replace(/(?:^|[\s,;:–-])*\|(?:[\s,;:.–|-])*/g, " ")
      .replace(/^[\s,;:.–-]+|[\s,;:–-]+$/g, ""),
  );
  return contact(name.slice(0, 120), uniquePhones(phones), { headcount: headcount || null, gents, ladies, kids });
}

export function parsePastedList(text: string): ParsedContact[] {
  if (/BEGIN:VCARD/i.test(text)) return parseVcf(text);
  const out: ParsedContact[] = [];
  // Invisible direction marks come along when copying from WhatsApp.
  const clean = text.replace(/[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, "").replace(/[\u00A0\u202F]/g, " ").replace(/\t/g, " , ");
  for (const rawLine of clean.split(/\r\n|\n|\r/)) {
    const line = rawLine.replace(WHATSAPP_PREFIX, "").trim();
    if (!line || /^<.*omitted>$/i.test(line)) continue;
    const row = parseLine(line);
    const bare = row.headcount === null && row.gents === null && row.ladies === null && row.kids === null;

    if (!row.phones.length && bare) {
      if (/:$/.test(line)) continue; // a heading such as "Friends:"
      if ((line.match(/,/g) ?? []).length >= 2) {
        for (const n of line.split(",")) if (tidy(n)) out.push(contact(tidy(n).slice(0, 120), []));
        continue;
      }
    }
    // The number on the line below the name.
    const prev = out[out.length - 1];
    if (!row.name && row.phones.length && prev?.name && !prev.phones.length) {
      prev.phones = row.phones;
      prev.headcount ??= row.headcount;
      continue;
    }
    if (row.name || row.phones.length) out.push(row);
  }
  return out;
}
