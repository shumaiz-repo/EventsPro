// AWS Amplify creates tables from the plain SQL files in migrations/, not from prisma/migrations.
// This copies each Prisma migration there and locks its tables, so Amplify's own web API can never read them.
//   node scripts/amplify-migrations.mjs          write missing files
//   node scripts/amplify-migrations.mjs --check  only report (used by the tests)
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const from = "prisma/migrations";
const to = "migrations";
const check = process.argv.includes("--check");
const problems = [];

mkdirSync(to, { recursive: true });
const names = readdirSync(from, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
for (const name of names) {
  const sql = readFileSync(`${from}/${name}/migration.sql`, "utf8").replace(/\r\n/g, "\n").trimEnd();
  const tables = [...sql.matchAll(/^CREATE TABLE "(\w+)"/gm)].map((m) => m[1]);
  const lock = tables.length ? `\n\n-- Only the app reads these tables\n${tables.map((t) => `ALTER TABLE "${t}" ENABLE ROW LEVEL SECURITY;`).join("\n")}` : "";
  const wanted = `-- Made by scripts/amplify-migrations.mjs from ${from}/${name}. Do not edit.\n${sql}${lock}\n`;
  const file = `${to}/${name}.sql`;
  const current = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null;
  if (current === wanted) continue;
  // Amplify refuses a file that changed after it was applied, so never rewrite one silently.
  if (current !== null) problems.push(`${file} differs from ${from}/${name}. Add a new migration instead of changing an old one.`);
  else if (check) problems.push(`${file} is missing. Run: npm run db:amplify`);
  else {
    writeFileSync(file, wanted);
    console.log(`Wrote ${file}`);
  }
}
for (const f of readdirSync(to)) if (!names.includes(f.replace(/\.sql$/, ""))) problems.push(`${to}/${f} has no Prisma migration.`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
