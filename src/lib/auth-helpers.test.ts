import { describe, expect, it } from "vitest";
import { passwordProblem, safeNext } from "./auth-helpers";

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/reset-password")).toBe("/reset-password");
    expect(safeNext("/journal?x=1")).toBe("/journal?x=1");
  });
  it("refuses other sites and odd paths", () => {
    expect(safeNext("https://evil.example")).toBe("/journal");
    expect(safeNext("//evil.example")).toBe("/journal");
    expect(safeNext("/\\evil.example")).toBe("/journal");
    expect(safeNext(null)).toBe("/journal");
  });
});

describe("passwordProblem", () => {
  it("needs 8 to 72 bytes", () => {
    expect(passwordProblem("short")).toMatch(/at least 8/);
    expect(passwordProblem("long enough")).toBeNull();
    expect(passwordProblem("é".repeat(37))).toMatch(/at most 72/); // 74 bytes
  });
});
