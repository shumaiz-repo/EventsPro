import { describe, expect, it } from "vitest";
import { parsePastedList, parseVcf } from "@/lib/contacts";

describe("contacts file", () => {
  it("reads names and every number, and skips repeats", () => {
    const r = parseVcf(
      [
        "BEGIN:VCARD", "VERSION:3.0", "N:Kutty;Rasheed;;;", "FN:Rasheed Kutty",
        "TEL;TYPE=CELL:+91 90000 00001", "item1.TEL;type=HOME:0495 200 0001", "TEL:+919000000001", "END:VCARD",
        "BEGIN:VCARD", "VERSION:4.0", "N:Beevi;Ayisha;;;", "TEL;VALUE=uri:tel:+971500000002", "END:VCARD",
      ].join("\r\n"),
    );
    expect(r.map((c) => [c.name, c.phones])).toEqual([
      ["Rasheed Kutty", ["+91 90000 00001", "0495 200 0001"]],
      ["Ayisha Beevi", ["+971500000002"]],
    ]);
  });

  it("reads folded lines and quoted-printable names", () => {
    const r = parseVcf(
      "BEGIN:VCARD\nVERSION:2.1\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=E0=B4=85=E0=B4=B2=\n=E0=B4=BF\nTEL;CELL:9000000003\nPHOTO;BASE64:AAAA\n BBBB\nEND:VCARD\n" +
        "BEGIN:VCARD\nFN:A very long\n  name\nTEL:9000000004\nEND:VCARD",
    );
    expect(r.map((c) => c.name)).toEqual(["അലി", "A very long name"]);
  });

  it("returns nothing for some other file", () => {
    expect(parseVcf("Name,Phone\nAli,9000000001")).toEqual([]);
  });
});

describe("pasted list", () => {
  const one = (line: string) => {
    const r = parsePastedList(line);
    expect(r).toHaveLength(1);
    return r[0];
  };

  it.each([
    ["1. Rasheed & family 90000 00001 - 5", "Rasheed & family", ["90000 00001"], 5],
    ["Najeeb +971 50 000 0002", "Najeeb", ["+971 50 000 0002"], null],
    ["Suhra, 9000000003, 4 people", "Suhra", ["9000000003"], 4],
    ["- Basheer (3) 9000000004", "Basheer", ["9000000004"], 3],
    ["9000000005 Hamza", "Hamza", ["9000000005"], null],
    ["Faisal 9000000006 2", "Faisal", ["9000000006"], 2],
    ["Mariyam", "Mariyam", [], null],
  ])("%s", (line, name, phones, headcount) => {
    expect(one(line)).toMatchObject({ name, phones, headcount });
  });

  it("reads gents, ladies and kids", () => {
    expect(one("Ayisha Beevi 90000 00003, 1 gent 2 ladies 1 kid")).toMatchObject({ name: "Ayisha Beevi", gents: 1, ladies: 2, kids: 1 });
  });

  it("drops the date and sender of copied WhatsApp messages", () => {
    const r = parsePastedList("[17/01/27, 10:15:02] Ali: Rasheed 9000000001\n17/01/2027, 10:16 am - Ali: Suhra 9000000002\n[17/01/27, 10:17] Ali: <Media omitted>");
    expect(r.map((c) => [c.name, c.phones[0]])).toEqual([["Rasheed", "9000000001"], ["Suhra", "9000000002"]]);
  });

  it("joins a number to the name on the line above and splits comma lists", () => {
    const r = parsePastedList("Friends:\nRasheed\n9000000001\nAnu, Binu, Cinu");
    expect(r.map((c) => [c.name, c.phones])).toEqual([["Rasheed", ["9000000001"]], ["Anu", []], ["Binu", []], ["Cinu", []]]);
  });
});
