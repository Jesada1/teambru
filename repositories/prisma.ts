import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

/**
 * Data layer — Prisma client (Prisma 7 + PostgreSQL driver adapter).
 * Import only from repositories / server services / API routes — never from client UI.
 */

declare global {
  // eslint-disable-next-line no-var
  var __teambruPrisma: PrismaClient | undefined;
}

export class DbNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not set. Start Postgres and add it to .env.");
    this.name = "DbNotConfiguredError";
  }
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getPrisma(): PrismaClient {
  const url = process.env.DATABASE_URL;
  if (!url) throw new DbNotConfiguredError();

  if (!globalThis.__teambruPrisma) {
    const adapter = new PrismaPg(url);
    globalThis.__teambruPrisma = new PrismaClient({
      adapter,
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    });
  }
  return globalThis.__teambruPrisma;
}
