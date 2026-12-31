import { describe, expect, it } from "vitest";
import { runPackageBin } from "@/scripts/run-bin.mjs";

describe("run-bin helper", () => {
  it("runs drizzle-kit --version", () => {
    const result = runPackageBin("drizzle-kit", ["--version"], {
      stdio: "pipe",
    });
    expect(result.status).toBe(0);
    expect(result.stdout.trim().length).toBeGreaterThan(0);
  });

  it("runs tsx --version", () => {
    const result = runPackageBin("tsx", ["--version"], {
      stdio: "pipe",
    });
    expect(result.status).toBe(0);
    expect(result.stdout.trim().length).toBeGreaterThan(0);
  });
});
