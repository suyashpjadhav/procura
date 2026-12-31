import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ALLOWED_TOOLS = new Set(["drizzle-kit", "tsx"]);

/**
 * @param {string} name
 * @param {string} [projectRoot]
 * @returns {string}
 */
export function resolvePackageBin(name, projectRoot = process.cwd()) {
  if (!ALLOWED_TOOLS.has(name)) {
    throw new Error(`Unsupported tool "${name}". Expected drizzle-kit or tsx.`);
  }

  const dir = join(projectRoot, "node_modules", name);
  const { bin } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const binRel = typeof bin === "string" ? bin : bin[name];
  if (!binRel) {
    throw new Error(`No bin entry found for "${name}".`);
  }
  return resolve(dir, binRel);
}

/**
 * @param {string} name
 * @param {string[]} args
 * @param {{ env?: NodeJS.ProcessEnv; projectRoot?: string; stdio?: "inherit" | "pipe" }} [options]
 */
export function runPackageBin(name, args, options = {}) {
  const file = resolvePackageBin(name, options.projectRoot);
  return spawnSync(process.execPath, [file, ...args], {
    stdio: options.stdio ?? "inherit",
    env: options.env ?? process.env,
    encoding: "utf8",
  });
}
