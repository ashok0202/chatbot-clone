import "dotenv/config";
import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./contract.d";
import contractJson from "./contract.json" with { type: "json" };

export const contract = contractFromJson<Contract>(contractJson);

const globalForPrisma = globalThis as unknown as {
  prismaDb: ReturnType<typeof createDb> | undefined;
};

function createDb() {
  return postgres({
    contract,
    url: process.env["DATABASE_URL"]!,
  });
}

export const db = globalForPrisma.prismaDb ?? createDb();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prismaDb = db;
}
