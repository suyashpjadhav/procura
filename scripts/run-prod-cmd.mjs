import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import dotenv from "dotenv";
import { runPackageBin } from "./run-bin.mjs";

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
if (tool !== "drizzle-kit" && tool !== "tsx") {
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

const result = runPackageBin(tool, args, { env: process.env });
process.exit(result.status ?? 1);
