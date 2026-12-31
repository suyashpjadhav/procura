import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/mcp/route";

const TEST_KEY = "prc_test_key_for_unit_tests_only";
const TEST_KEY_HASH = createHash("sha256").update(TEST_KEY).digest("hex");

function makeMcpRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost:3000/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
      params: {},
    }),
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
  const originalHash = process.env.DEMO_API_KEY_HASH;

  beforeEach(() => {
    process.env.DEMO_API_KEY_HASH = TEST_KEY_HASH;
  });

  afterEach(() => {
    if (originalHash === undefined) {
      delete process.env.DEMO_API_KEY_HASH;
    } else {
      process.env.DEMO_API_KEY_HASH = originalHash;
    }
  });

  it("returns 401 when Authorization header is missing", async () => {
    const response = await POST(makeMcpRequest());
    expect(response.status).toBe(401);
  });

  it("returns 401 when Bearer key is wrong", async () => {
    const response = await POST(
      makeMcpRequest({ Authorization: "Bearer prc_wrong_key" }),
    );
    expect(response.status).toBe(401);
  });

  it("lists the ping tool when Bearer key is correct", async () => {
    const response = await POST(
      makeMcpRequest({ Authorization: `Bearer ${TEST_KEY}` }),
    );
    expect(response.status).toBe(200);

    const payload = (await parseMcpResponse(response)) as {
      result?: { tools?: Array<{ name: string }> };
    };
    const toolNames = payload.result?.tools?.map((t) => t.name) ?? [];
    expect(toolNames).toContain("ping");
  });
});
