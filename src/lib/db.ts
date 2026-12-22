import { createDatabaseConnector } from "@aws-amplifygen3/db-js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/** AWS Amplify has no fixed database password: each new connection asks for a short-lived one. */
function amplifyDatabase() {
  const db = createDatabaseConnector();
  return {
    host: process.env.AMPLIFY_DATABASE_HOST,
    port: Number(process.env.AMPLIFY_DATABASE_PORT),
    database: process.env.AMPLIFY_DATABASE_NAME,
    user: "amplify_admin",
    password: async () => (await db.credentials()).password,
    ssl: { rejectUnauthorized: true },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000, // the free plan's database sleeps and needs a few seconds to wake
  };
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter: new PrismaPg(process.env.AMPLIFY_DATABASE_HOST ? amplifyDatabase() : { connectionString: process.env.DATABASE_URL }),
    // Room for a sleeping database to wake up before a transaction gives up.
    transactionOptions: { maxWait: 15_000, timeout: 15_000 },
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export type Tx = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;
