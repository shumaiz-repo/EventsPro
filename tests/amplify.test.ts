import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";

it("has every table change ready for Amplify, with all tables locked", () => {
  execFileSync("node", ["scripts/amplify-migrations.mjs", "--check"]);
  const sql = readdirSync("migrations").map((f) => readFileSync(`migrations/${f}`, "utf8")).join("\n");
  const names = (re: RegExp) => [...sql.matchAll(re)].map((m) => m[1]).sort();
  const created = names(/CREATE TABLE "(\w+)"/g);
  expect(created).toContain("Guest");
  expect(names(/ALTER TABLE "(\w+)" ENABLE ROW LEVEL SECURITY/g)).toEqual(created);
  expect(sql).not.toMatch(/\b(GRANT|COMMIT)\b/);
});
