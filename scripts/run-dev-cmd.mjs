import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { runPackageBin } from "./run-bin.mjs";

const envPath = path.resolve(process.cwd(), ".env.local");

if (!fs.existsSync(envPath)) {
  console.error("Missing .env.local file.");
  process.exit(1);
}

dotenv.config({ path: envPath });

const [tool, ...args] = process.argv.slice(2);
if (tool !== "drizzle-kit" && tool !== "tsx") {
  console.error("Usage: node scripts/run-dev-cmd.mjs <drizzle-kit|tsx> ...args");
  process.exit(1);
}

const result = runPackageBin(tool, args, { env: process.env });
process.exit(result.status ?? 1);
