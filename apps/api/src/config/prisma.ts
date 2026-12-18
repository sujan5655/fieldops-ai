import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured");
}

// Rust-free Prisma Client using the node-postgres driver adapter.
const adapter = new PrismaPg({ connectionString });

export const prisma = new PrismaClient({ adapter });
