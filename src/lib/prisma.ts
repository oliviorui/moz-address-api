import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";

import { env } from "../config/env.js";

import { PrismaClient } from "../generated/prisma/client.js";

const connectionString = env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL environment variable is not defined."
  );
}

const pool = new Pool({
  connectionString,

  connectionTimeoutMillis:
    env.DATABASE_CONNECTION_TIMEOUT_MS
});

const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({
  adapter
});

export async function pingDatabase() {
  await prisma.$queryRaw`SELECT 1`;
}

export async function closeDatabase() {
  await prisma.$disconnect();
  await pool.end();
}
