import { PrismaClient, type Prisma } from "@prisma/client";
import { PrismaD1 } from "@prisma/adapter-d1";
import { bunnyRuntime } from "./runtime.js";

let prismaClient: PrismaClient | null = null;

function getClient() {
  if (!prismaClient) {
    prismaClient = bunnyRuntime.d1
      ? new PrismaClient({ adapter: new PrismaD1(bunnyRuntime.d1) })
      : new PrismaClient();
  }
  return prismaClient;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export async function runDbBatch(queries: Prisma.PrismaPromise<unknown>[]) {
  if (bunnyRuntime.d1) {
    const results: unknown[] = [];
    for (const query of queries) results.push(await query);
    return results;
  }
  return prisma.$transaction(queries);
}
