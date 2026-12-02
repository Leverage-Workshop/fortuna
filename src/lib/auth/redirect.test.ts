import { describe, expect, it } from "vitest";
import { safeNextPath } from "./redirect";

describe("safeNextPath", () => {
  it("keeps same-site paths", () => {
    expect(safeNextPath("/settings")).toBe("/settings");
    expect(safeNextPath("/runs/abc?tab=trace")).toBe("/runs/abc?tab=trace");
  });

  it("falls back for anything that could leave the site", () => {
    for (const value of ["https://evil.example", "//evil.example", "/\\evil.example", "settings", "/ x", "", undefined, ["/settings"]]) {
      expect(safeNextPath(value)).toBe("/settings");
    }
  });
});
