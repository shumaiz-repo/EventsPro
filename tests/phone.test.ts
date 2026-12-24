import { describe, expect, it } from "vitest";
import { FIRST_COUNTRIES, OTHER_COUNTRIES, joinPhone, phoneWarning, splitPhone } from "@/lib/countries";
import { normalizePhone, phonesMatch, phoneSearchFragment, splitCountryCode } from "@/lib/phone";

describe("phone normaliser", () => {
  it("matches +971 / 00971 / 050 forms of a UAE mobile", () => {
    const forms = ["+971 50 123 4567", "00971501234567", "050 123 4567", "+971-50-123-4567", "0501234567"];
    const keys = forms.map((f) => normalizePhone(f).matchKey);
    expect(new Set(keys)).toEqual(new Set(["501234567"]));
    for (const f of forms) expect(phonesMatch(f, "+971501234567")).toBe(true);
    expect(normalizePhone("00971501234567").e164).toBe("+971501234567");
  });

  it("matches +91 10-digit numbers with or without code, spaces or brackets", () => {
    const forms = ["+91 98470 12345", "9847012345", "(984) 701-2345", "919847012345", "0091 9847012345", "+91 09847012345"];
    for (const f of forms) {
      const n = normalizePhone(f);
      expect(n.matchKey).toBe("9847012345");
      expect(n.valid).toBe(true);
    }
    expect(normalizePhone("98470 12345").e164).toBe("+919847012345");
  });

  it("uses the last 9 digits for other countries", () => {
    expect(normalizePhone("+966 55 123 4567").matchKey).toBe("551234567");
    expect(normalizePhone("+974 3344 5566").matchKey).toBe("33445566");
    expect(phonesMatch("+966551234567", "00966 55 123 4567")).toBe(true);
  });

  it("does not match different numbers", () => {
    expect(phonesMatch("+91 98470 12345", "+91 98470 12346")).toBe(false);
    expect(phonesMatch("+971 50 123 4567", "+971 55 123 4567")).toBe(false);
  });

  it("uses the function's default country for local numbers", () => {
    expect(normalizePhone("050 123 4567", "+971").e164).toBe("+971501234567");
  });

  it("rejects junk", () => {
    expect(normalizePhone("abc").valid).toBe(false);
    expect(normalizePhone("123").valid).toBe(false);
  });

  it("builds search fragments", () => {
    expect(phoneSearchFragment("+91 98470 12345")).toBe("847012345");
    expect(phoneSearchFragment("98470")).toBe("98470");
  });
});

describe("country picker", () => {
  it("starts with India, the UAE and the GCC, and has every code once", () => {
    expect(FIRST_COUNTRIES.map((c) => c.short)).toEqual(["IN", "AE", "SA", "QA", "KW", "OM", "BH"]);
    const all = [...FIRST_COUNTRIES, ...OTHER_COUNTRIES];
    expect(new Set(all.map((c) => c.code)).size).toBe(all.length);
    for (const c of all) expect(`+${splitCountryCode(`${c.code.slice(1)}5550001`)}`).toBe(c.code);
    const names = OTHER_COUNTRIES.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("joins the chosen code with only the number, typed one key at a time", () => {
    let value = "";
    for (const key of "98470 12345") value = joinPhone("+91", splitPhone(value, "+91").national + key);
    expect(value).toBe("+91 98470 12345");
    expect(splitPhone(value, "+91")).toEqual({ code: "+91", national: "98470 12345" });
    expect(joinPhone("+91", "")).toBe("");
    expect(joinPhone("+91", "ab")).toBe("");
    expect(normalizePhone(joinPhone("+971", "050 123 4567")).e164).toBe("+971501234567");
  });

  it("understands a whole number that is pasted", () => {
    expect(joinPhone("+91", "+971 50 123 4567")).toBe("+971 501234567");
    expect(joinPhone("+91", "00971501234567")).toBe("+971 501234567");
    expect(joinPhone("+91", "919847012345")).toBe("+91 9847012345");
  });

  it("shows numbers saved in any form, and warns about an unusual length", () => {
    expect(splitPhone("9847012345", "+91")).toEqual({ code: "+91", national: "9847012345" });
    expect(splitPhone("+971501234567", "+91")).toEqual({ code: "+971", national: "501234567" });
    expect(splitPhone("", "+971")).toEqual({ code: "+971", national: "" });
    expect(phoneWarning("+91 98470 12345", "+91")).toBeNull();
    expect(phoneWarning("+91 501234567", "+91")).toContain("10 digits");
    expect(phoneWarning("", "+91")).toBeNull();
  });
});
