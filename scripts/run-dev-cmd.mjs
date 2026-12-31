import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import dotenv from "dotenv";

const require = createRequire(import.meta.url);
const envPath = path.resolve(process.cwd(), ".env.local");

if (!fs.existsSync(envPath)) {
  console.error("Missing .env.local file.");
  process.exit(1);
}

dotenv.config({ path: envPath });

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
  console.error("Usage: node scripts/run-dev-cmd.mjs <drizzle-kit|tsx> ...args");
  process.exit(1);
}

const result = spawnSync(process.execPath, [entrypoints[tool], ...args], {
  stdio: "inherit",
  env: process.env,
});

process.exit(result.status ?? 1);
