import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ getPool: () => ({ query: vi.fn().mockRejectedValue(new Error("down")) }) }));

describe("checkDatabase", () => {
  it("reports unreachable instead of throwing", async () => {
    const { checkDatabase } = await import("./health");
    await expect(checkDatabase()).resolves.toBe("unreachable");
  });
});
