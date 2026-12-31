import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/mcp/route";
import { workspaces } from "@/db/schema";
import { createApiKey, revokeApiKey } from "@/lib/api-keys";
import { listQuoteRequests } from "@/lib/quote-requests";
import { setupTestDb } from "./helpers/pglite";

function makeMcpRequest(
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost:3000/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

async function parseMcpResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream")) {
    const text = await response.text();
    const dataLine = text
      .split("\n")
      .find((line) => line.startsWith("data: "));
    if (!dataLine) {
      throw new Error(`Unexpected SSE response: ${text}`);
    }
    return JSON.parse(dataLine.slice("data: ".length));
  }
  return response.json();
}

describe("POST /api/mcp", () => {
  let ctx: Awaited<ReturnType<typeof setupTestDb>>;
  let workspaceId: string;
  let validKey: string;
  let keyId: string;

  beforeEach(async () => {
    ctx = await setupTestDb();
    workspaceId = randomUUID();
    await ctx.db
      .insert(workspaces)
      .values({ id: workspaceId, name: "MCP Test Workspace" });
    const created = await createApiKey(workspaceId, "Test Key");
    validKey = created.key;
    keyId = created.id;
  });

  afterEach(async () => {
    await ctx.teardown();
  });

  it("returns 401 when Authorization header is missing", async () => {
    const response = await POST(
      makeMcpRequest({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    );
    expect(response.status).toBe(401);
  });

  it("returns 401 when Bearer key is wrong", async () => {
    const response = await POST(
      makeMcpRequest(
        { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        { Authorization: "Bearer prc_wrong_key" },
      ),
    );
    expect(response.status).toBe(401);
  });

  it("returns 401 when Bearer key is revoked", async () => {
    await revokeApiKey(workspaceId, keyId);
    const response = await POST(
      makeMcpRequest(
        { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        { Authorization: `Bearer ${validKey}` },
      ),
    );
    expect(response.status).toBe(401);
  });

  it("lists ping and all 5 procurement tools when Bearer key is valid", async () => {
    const response = await POST(
      makeMcpRequest(
        { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
        { Authorization: `Bearer ${validKey}` },
      ),
    );
    expect(response.status).toBe(200);

    const payload = (await parseMcpResponse(response)) as {
      result?: { tools?: Array<{ name: string }> };
    };
    const toolNames = payload.result?.tools?.map((t) => t.name) ?? [];
    expect(toolNames).toEqual(
      expect.arrayContaining([
        "ping",
        "create_quote_request",
        "update_quote_request",
        "list_quote_requests",
        "get_quote_comparison",
        "save_recommendation",
      ]),
    );
  });

  it("creates a real draft quote request via create_quote_request", async () => {
    const response = await POST(
      makeMcpRequest(
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: {
            name: "create_quote_request",
            arguments: {
              title: "20 Laptops and 20 Monitors",
              summary: "New office hardware",
              deliveryLocation: "Bengaluru",
              neededBy: "2027-01-15",
              deadline: "2027-01-10",
              items: [
                {
                  name: "Laptop",
                  specification: "16GB RAM, 512GB SSD",
                  quantity: 20,
                  unit: "pcs",
                },
              ],
            },
          },
        },
        { Authorization: `Bearer ${validKey}` },
      ),
    );
    expect(response.status).toBe(200);

    const payload = (await parseMcpResponse(response)) as {
      result?: { isError?: boolean; content?: Array<{ text: string }> };
    };
    expect(payload.result?.isError).not.toBe(true);

    const rows = await listQuoteRequests(workspaceId);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe("20 Laptops and 20 Monitors");
    expect(rows[0].status).toBe("draft");
  });
});
