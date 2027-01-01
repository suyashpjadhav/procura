import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workspaces } from "@/db/schema";
import {
  createApiKey,
  findWorkspaceByKey,
  listApiKeys,
  revokeApiKey,
} from "@/lib/api-keys";
import { setupTestDb } from "./helpers/pglite";

describe("api-keys", () => {
  let ctx: Awaited<ReturnType<typeof setupTestDb>>;
  let workspaceA: string;
  let workspaceB: string;

  beforeEach(async () => {
    ctx = await setupTestDb();
    workspaceA = randomUUID();
    workspaceB = randomUUID();
    await ctx.db.insert(workspaces).values([
      { id: workspaceA, name: "Workspace A" },
      { id: workspaceB, name: "Workspace B" },
    ]);
  });

  afterEach(async () => {
    await ctx.teardown();
  });

  it("resolves a valid key to its workspace", async () => {
    const created = await createApiKey(workspaceA, "Claude Desktop");
    const found = await findWorkspaceByKey(created.key);
    expect(found).toEqual({ workspaceId: workspaceA });
  });

  it("returns null for a wrong or empty key", async () => {
    await createApiKey(workspaceA, "Claude Desktop");
    expect(await findWorkspaceByKey("prc_wrong_key")).toBeNull();
    expect(await findWorkspaceByKey("")).toBeNull();
  });

  it("returns null for a revoked key", async () => {
    const created = await createApiKey(workspaceA, "Claude Desktop");
    const revoked = await revokeApiKey(workspaceA, created.id);
    expect(revoked).toBe(true);
    expect(await findWorkspaceByKey(created.key)).toBeNull();
  });

  it("does not allow another workspace to revoke a key", async () => {
    const created = await createApiKey(workspaceA, "Claude Desktop");
    const revoked = await revokeApiKey(workspaceB, created.id);
    expect(revoked).toBe(false);
    expect(await findWorkspaceByKey(created.key)).toEqual({
      workspaceId: workspaceA,
    });
  });

  it("lists only active keys belonging to the requested workspace", async () => {
    const keyA1 = await createApiKey(workspaceA, "Claude Desktop");
    const keyA2 = await createApiKey(workspaceA, "Claude Web");
    const keyB = await createApiKey(workspaceB, "Other Workspace Key");

    await revokeApiKey(workspaceA, keyA1.id);

    const listA = await listApiKeys(workspaceA);
    expect(listA).toHaveLength(1);
    expect(listA[0].id).toBe(keyA2.id);
    expect(listA[0].name).toBe("Claude Web");
    expect(listA[0].lastFour).toBe(keyA2.lastFour);
    expect("keyHash" in listA[0]).toBe(false);

    const listB = await listApiKeys(workspaceB);
    expect(listB).toHaveLength(1);
    expect(listB[0].id).toBe(keyB.id);
  });

  it("supports multiple active keys and revoking one keeps others active", async () => {
    const first = await createApiKey(workspaceA, "First");
    const second = await createApiKey(workspaceA, "Second");

    expect(await revokeApiKey(workspaceA, first.id)).toBe(true);
    expect(await findWorkspaceByKey(first.key)).toBeNull();
    expect(await findWorkspaceByKey(second.key)).toEqual({
      workspaceId: workspaceA,
    });
  });

  it("validates key name when creating a key", async () => {
    await expect(createApiKey(workspaceA, "   ")).rejects.toThrow();
    await expect(createApiKey(workspaceA, "a".repeat(101))).rejects.toThrow();
  });
});
