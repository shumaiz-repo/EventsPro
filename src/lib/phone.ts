// One phone normaliser, shared by the browser and the server.
//
// Rules (requirements 6.3):
//  1. Strip spaces, dashes, dots, slashes and parentheses.
//  2. Leading "00" becomes "+".
//  3. No country code: use the function's default (e.g. +91); a trunk "0" is dropped.
//  4. Match key = national suffix: +91 -> last 10 digits, +971 -> last 9, others -> last 9.
//  5. Two numbers match when their full digits or their match keys are equal.

// ITU country codes are prefix-free, so we can split greedily.
const ONE_DIGIT = new Set(["1", "7"]);
const TWO_DIGIT = new Set([
  "20", "27", "30", "31", "32", "33", "34", "36", "39", "40", "41", "43", "44", "45", "46", "47",
  "48", "49", "51", "52", "53", "54", "55", "56", "57", "58", "60", "61", "62", "63", "64", "65",
  "66", "81", "82", "84", "86", "90", "91", "92", "93", "94", "95", "98",
]);

export function splitCountryCode(digits: string): string {
  if (ONE_DIGIT.has(digits.slice(0, 1))) return digits.slice(0, 1);
  if (TWO_DIGIT.has(digits.slice(0, 2))) return digits.slice(0, 2);
  return digits.slice(0, 3);
}

export function suffixLength(countryCodeDigits: string): number {
  if (countryCodeDigits === "91") return 10;
  if (countryCodeDigits === "971") return 9;
  return 9;
}

export interface NormalizedPhone {
  raw: string;
  /** Best-effort E.164, e.g. +971501234567 */
  e164: string;
  countryCode: string;
  national: string;
  matchKey: string;
  valid: boolean;
}

export function cleanPhoneInput(raw: string): string {
  let s = (raw ?? "").trim().replace(/[\s\-().\/ ]/g, "");
  if (s.startsWith("00")) s = "+" + s.slice(2);
  return s;
}

export function normalizePhone(raw: string, defaultCountryCode = "+91"): NormalizedPhone {
  const cleaned = cleanPhoneInput(raw);
  const hasPlus = cleaned.startsWith("+");
  const digits = cleaned.replace(/\D/g, "");
  const defaultCc = defaultCountryCode.replace(/\D/g, "") || "91";

  let cc: string;
  let national: string;
  if (hasPlus) {
    cc = splitCountryCode(digits);
    national = digits.slice(cc.length);
  } else if (digits.startsWith("0")) {
    // Local number with a trunk prefix, e.g. UAE 050 123 4567
    cc = defaultCc;
    national = digits;
  } else if (digits.length > 10) {
    // Country code typed without "+", e.g. 919847012345
    cc = splitCountryCode(digits);
    national = digits.slice(cc.length);
  } else {
    cc = defaultCc;
    national = digits;
  }
  national = national.replace(/^0+/, "");

  const valid = /^\d{6,14}$/.test(national) && /^[+\d]+$/.test(cleaned);
  return {
    raw,
    e164: `+${cc}${national}`,
    countryCode: `+${cc}`,
    national,
    matchKey: national.slice(-suffixLength(cc)),
    valid,
  };
}

export function phonesMatch(a: string, b: string, defaultCountryCode = "+91"): boolean {
  const x = normalizePhone(a, defaultCountryCode);
  const y = normalizePhone(b, defaultCountryCode);
  if (!x.national || !y.national) return false;
  return x.e164 === y.e164 || x.matchKey === y.matchKey;
}

/** The columns a guest's numbers are saved in. The WhatsApp ones stay empty when it is the calling number. */
export function numberColumns(phone: NormalizedPhone | null, whatsapp: NormalizedPhone | null) {
  const other = whatsapp && whatsapp.e164 !== phone?.e164 ? whatsapp : null;
  return {
    phoneRaw: phone?.raw.trim() ?? "",
    phoneE164: phone?.e164 ?? "",
    phoneMatchKey: phone?.matchKey ?? "",
    waRaw: other?.raw.trim() ?? null,
    waE164: other?.e164 ?? null,
    waMatchKey: other?.matchKey ?? null,
  };
}

/** The number to use for WhatsApp, or "" when the guest has no number at all. */
export const waNumber = (g: { phoneE164: string; waE164: string | null }): string => g.waE164 || g.phoneE164;
/** The same rule as a database filter. */
export const waNumberIs = (e164: string) => ({ OR: [{ waE164: e164 }, { waE164: null, phoneE164: e164 }] });

/** Digits to look for inside stored match keys when searching by part of a number. */
export function phoneSearchFragment(q: string): string {
  return cleanPhoneInput(q).replace(/\D/g, "").replace(/^0+/, "").slice(-9);
}
