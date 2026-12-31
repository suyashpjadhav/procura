import { createHash, randomBytes } from "node:crypto";

const key = `prc_${randomBytes(24).toString("base64url")}`;
const hash = createHash("sha256").update(key).digest("hex");

console.log(`API Key: ${key}`);
console.log(`SHA-256: ${hash}`);
