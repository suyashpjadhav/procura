import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workspaces } from "@/db/schema";
import { createApiKey, findWorkspaceByKey, revokeApiKey } from "@/lib/api-keys";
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
});
