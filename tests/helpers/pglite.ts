import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { type Database, setDbForTests } from "@/db";
import * as schema from "@/db/schema";
import { resetAuthForTests } from "@/lib/auth";

export async function setupTestDb() {
  process.env.BETTER_AUTH_SECRET =
    process.env.BETTER_AUTH_SECRET || "test_secret_for_vitest_only_32_chars";
  process.env.BETTER_AUTH_URL =
    process.env.BETTER_AUTH_URL || "http://localhost:3000";

  const client = new PGlite();
  const testDb = drizzle(client, { schema });
  await migrate(testDb, {
    migrationsFolder: path.resolve(process.cwd(), "drizzle"),
  });

  setDbForTests(testDb as unknown as Database);
  resetAuthForTests();

  return {
    client,
    db: testDb,
    async teardown() {
      setDbForTests(null);
      resetAuthForTests();
      await client.close();
    },
  };
}
