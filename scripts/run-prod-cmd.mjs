import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { createRequire } from "node:module";
import dotenv from "dotenv";

const require = createRequire(import.meta.url);
const envPath = path.resolve(process.cwd(), ".env.production-db");

if (!fs.existsSync(envPath)) {
  console.error("Missing .env.production-db file.");
  process.exit(1);
}

dotenv.config({ path: envPath });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set in .env.production-db.");
  process.exit(1);
}

let hostname = "";
try {
  hostname = new URL(databaseUrl).hostname;
} catch {
  console.error("DATABASE_URL in .env.production-db is not a valid URL.");
  process.exit(1);
}

const [tool, ...args] = process.argv.slice(2);
const entrypoints = {
  "drizzle-kit": path.join(
    path.dirname(require.resolve("drizzle-kit/package.json")),
    "bin.cjs",
  ),
  tsx: path.join(
    path.dirname(require.resolve("tsx/package.json")),
    "dist",
    "cli.mjs",
  ),
};

if (!tool || !(tool in entrypoints)) {
  console.error("Usage: node scripts/run-prod-cmd.mjs <drizzle-kit|tsx> ...args");
  process.exit(1);
}

console.log(`Target database host: ${hostname}`);
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const answer = await rl.question('Type "production" to continue: ');
rl.close();

if (answer.trim() !== "production") {
  console.log("Aborted.");
  process.exit(1);
}

const result = spawnSync(process.execPath, [entrypoints[tool], ...args], {
  stdio: "inherit",
  env: process.env,
});

process.exit(result.status ?? 1);
