import { describe, expect, it } from "vitest";
import { normalizePhone, phonesMatch, phoneSearchFragment } from "@/lib/phone";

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
