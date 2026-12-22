import { execSync } from "node:child_process";

/** Recreates the test database schema once per run. Never touches DATABASE_URL. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is not set. Run tests with: docker compose run --rm app npm test");
  if (!/test/i.test(url)) throw new Error("TEST_DATABASE_URL must point at a test database (its name must contain 'test').");
  execSync("npx prisma db push --force-reset --skip-generate", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "ignore",
  });
}
