"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createApiKey, revokeApiKey } from "@/lib/api-keys";
import { requireAppSession } from "@/lib/session";

const createKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a name for this key.")
    .max(100, "Key name must be 100 characters or fewer."),
});

const revokeKeySchema = z.object({
  keyId: z.string().trim().min(1, "Key ID is required.").max(100),
});

export async function createApiKeyAction(rawInput: { name: string }) {
  const session = await requireAppSession();
  const parsed = createKeySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Enter a valid key name.",
    };
  }

  try {
    const created = await createApiKey(session.workspaceId, parsed.data.name);
    revalidatePath("/app/connect");
    return {
      ok: true as const,
      apiKey: {
        id: created.id,
        name: created.name,
        key: created.key,
        lastFour: created.lastFour,
        createdAt: created.createdAt.toISOString(),
      },
    };
  } catch {
    return {
      ok: false as const,
      error: "Could not create the API key. Try again.",
    };
  }
}

export async function revokeApiKeyAction(rawInput: { keyId: string }) {
  const session = await requireAppSession();
  const parsed = revokeKeySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: "Invalid key.",
    };
  }

  const revoked = await revokeApiKey(session.workspaceId, parsed.data.keyId);
  if (!revoked) {
    return {
      ok: false as const,
      error: "Could not find an active key to revoke.",
    };
  }

  revalidatePath("/app/connect");
  return { ok: true as const };
}
