import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys } from "@/db/schema";

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * Verifies an incoming Bearer API key against the api_keys table
 * using SHA-256 and constant-time comparison. Revoked keys are rejected.
 */
export async function findWorkspaceByKey(
  key: string,
): Promise<{ workspaceId: string } | null> {
  const trimmed = key.trim();
  if (!trimmed) {
    return null;
  }

  const incomingHash = hashApiKey(trimmed);
  const rows = await db
    .select({
      workspaceId: apiKeys.workspaceId,
      keyHash: apiKeys.keyHash,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, incomingHash), isNull(apiKeys.revokedAt)))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  const incomingDigest = Buffer.from(incomingHash, "hex");
  const storedDigest = Buffer.from(row.keyHash, "hex");
  if (
    incomingDigest.length !== storedDigest.length ||
    !timingSafeEqual(incomingDigest, storedDigest)
  ) {
    return null;
  }

  return { workspaceId: row.workspaceId };
}

/**
 * Creates a new API key for a workspace. Returns the raw key once.
 */
export async function createApiKey(
  workspaceId: string,
  name: string,
): Promise<{
  id: string;
  name: string;
  key: string;
  lastFour: string;
  createdAt: Date;
}> {
  if (!workspaceId.trim()) {
    throw new Error("workspaceId is required.");
  }
  const trimmedName = name.trim();
  if (!trimmedName || trimmedName.length > 100) {
    throw new Error("API key name must be between 1 and 100 characters.");
  }

  const id = randomUUID();
  const key = `prc_${randomBytes(24).toString("base64url")}`;
  const keyHash = hashApiKey(key);
  const lastFour = key.slice(-4);

  const [inserted] = await db
    .insert(apiKeys)
    .values({
      id,
      workspaceId,
      name: trimmedName,
      keyHash,
      lastFour,
    })
    .returning({
      id: apiKeys.id,
      name: apiKeys.name,
      lastFour: apiKeys.lastFour,
      createdAt: apiKeys.createdAt,
    });

  return {
    ...inserted,
    key,
  };
}

/**
 * Lists active (non-revoked) API keys for a workspace without exposing hashes.
 */
export async function listApiKeys(workspaceId: string): Promise<
  Array<{
    id: string;
    name: string;
    lastFour: string;
    createdAt: Date;
  }>
> {
  if (!workspaceId.trim()) {
    return [];
  }

  return db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      lastFour: apiKeys.lastFour,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.workspaceId, workspaceId), isNull(apiKeys.revokedAt)))
    .orderBy(desc(apiKeys.createdAt));
}

/**
 * Revokes an active API key belonging to the given workspace.
 */
export async function revokeApiKey(
  workspaceId: string,
  keyId: string,
): Promise<boolean> {
  if (!workspaceId.trim() || !keyId.trim()) {
    return false;
  }

  const updated = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(apiKeys.id, keyId),
        eq(apiKeys.workspaceId, workspaceId),
        isNull(apiKeys.revokedAt),
      ),
    )
    .returning({ id: apiKeys.id });

  return updated.length > 0;
}
