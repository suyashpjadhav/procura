import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Verifies an incoming API key against the SHA-256 hash in DEMO_API_KEY_HASH
 * using a constant-time comparison.
 */
export async function findWorkspaceByKey(
  key: string,
): Promise<{ workspaceId: string } | null> {
  const expectedHash = process.env.DEMO_API_KEY_HASH?.trim();
  if (!expectedHash || !/^[0-9a-f]{64}$/i.test(expectedHash) || !key) {
    return null;
  }

  const incomingDigest = createHash("sha256").update(key).digest();
  const expectedDigest = Buffer.from(expectedHash, "hex");

  if (incomingDigest.length !== expectedDigest.length) {
    return null;
  }

  if (!timingSafeEqual(incomingDigest, expectedDigest)) {
    return null;
  }

  return { workspaceId: "demo" };
}
