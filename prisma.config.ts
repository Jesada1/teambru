import { defineConfig } from "prisma/config";

// Prisma 7: datasource URL is configured here, not in schema.prisma.
// Set DATABASE_URL in .env (see .env.example). Falls back to the local
// docker-compose Postgres so `prisma generate` never fails on a missing var.
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url:
      process.env.DATABASE_URL ??
      "postgresql://teambru:teambru@localhost:5432/teambru?schema=public",
  },
});
