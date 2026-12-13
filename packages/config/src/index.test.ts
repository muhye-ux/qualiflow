import { describe, expect, it } from "vitest";
import { assertDemoDataAllowed, loadEnv } from "./index";

describe("loadEnv", () => {
  it("applies defaults for development", () => {
    const env = loadEnv({ DATABASE_URL: "postgres://x" });
    expect(env.APP_ENV).toBe("development");
    expect(env.DATA_REGION).toBe("eu");
  });
  it("rejects missing DATABASE_URL", () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL/);
  });
  it("requires secrets in production", () => {
    expect(() => loadEnv({ DATABASE_URL: "postgres://x", APP_ENV: "production" })).toThrow(/AUTH_SECRET/);
  });
});

describe("assertDemoDataAllowed", () => {
  it("blocks production and staging", () => {
    expect(() => assertDemoDataAllowed("production")).toThrow();
    expect(() => assertDemoDataAllowed("staging")).toThrow();
  });
  it("allows demo and development", () => {
    expect(() => assertDemoDataAllowed("demo")).not.toThrow();
    expect(() => assertDemoDataAllowed("development")).not.toThrow();
  });
});
