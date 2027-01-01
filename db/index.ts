import { attachDatabasePool } from "@vercel/functions";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

let poolInstance: Pool | null = null;
let dbInstance: Database | null = null;
let testDbInstance: Database | null = null;

/**
 * Allows tests to inject an in-memory PGlite Drizzle instance.
 */
export function setDbForTests(testDb: Database | null): void {
  testDbInstance = testDb;
}

/**
 * Lazily creates the pg Pool (attached to Vercel's pool lifecycle) and
 * returns the Drizzle database instance.
 */
export function getDb(): Database {
  if (testDbInstance) {
    return testDbInstance;
  }

  if (!dbInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not set. Configure it in .env.local or your environment.",
      );
    }

    poolInstance = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    poolInstance.on("error", (err) => {
      const maybeCode = "code" in err ? err.code : undefined;
      const code = typeof maybeCode === "string" ? maybeCode : "UNKNOWN";
      console.error("Database pool error:", code);
    });
    attachDatabasePool(poolInstance);
    dbInstance = drizzle(poolInstance, { schema });
  }

  return dbInstance;
}

/**
 * Lazy proxy so importing `db` at module scope never connects or throws
 * during `next build` when DATABASE_URL is absent (e.g., Preview builds).
 */
export const db: Database = new Proxy({} as Database, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
