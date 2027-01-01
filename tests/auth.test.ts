import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAuth } from "@/lib/auth";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/password-rules";
import { setupTestDb } from "./helpers/pglite";

describe("email and password sign-up", () => {
  let ctx: Awaited<ReturnType<typeof setupTestDb>>;

  beforeEach(async () => {
    ctx = await setupTestDb();
  });

  afterEach(async () => {
    await ctx.teardown();
  });

  async function signUp(password: string, email = "buyer@example.com") {
    const auth = getAuth();
    const response = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          name: "Asha Rao",
          email,
          password,
        }),
      }),
    );
    const body = (await response.json()) as {
      code?: string;
      user?: { id: string; email: string };
    };
    return { status: response.status, body };
  }

  it("creates an account with an 8-character password", async () => {
    const password = "a".repeat(PASSWORD_MIN_LENGTH);
    const result = await signUp(password);

    expect(result.status).toBe(200);
    expect(result.body.user?.email).toBe("buyer@example.com");
  });

  it("rejects a 7-character password with PASSWORD_TOO_SHORT", async () => {
    const password = "a".repeat(PASSWORD_MIN_LENGTH - 1);
    const result = await signUp(password);

    expect(result.status).toBe(400);
    expect(result.body.code).toBe("PASSWORD_TOO_SHORT");
  });

  it("rejects a password longer than 128 characters with PASSWORD_TOO_LONG", async () => {
    const password = "a".repeat(PASSWORD_MAX_LENGTH + 1);
    const result = await signUp(password);

    expect(result.status).toBe(400);
    expect(result.body.code).toBe("PASSWORD_TOO_LONG");
  });
});
