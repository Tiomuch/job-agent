import { describe, it, expect } from "vitest";
import { loadEnv } from "../src/env.js";

describe("loadEnv", () => {
  it("accepts a sheet id without a key file (keyless authentication)", () => {
    expect(loadEnv({ SHEET_ID: "1abcdefghijklmnop" }).SHEET_ID).toBe("1abcdefghijklmnop");
  });
  it("still accepts a key file path for local development", () => {
    expect(loadEnv({ SHEET_ID: "1abcdefghijklmnop", GOOGLE_APPLICATION_CREDENTIALS: "./k.json.key" }).GOOGLE_APPLICATION_CREDENTIALS).toBe("./k.json.key");
  });
  it("fails with a readable message when SHEET_ID is missing", () => {
    expect(() => loadEnv({})).toThrow(/SHEET_ID/);
  });
});
