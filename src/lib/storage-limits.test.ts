import { describe, expect, it } from "vitest";
import { megabytes, uploadProblem } from "./storage-limits";

describe("uploadProblem", () => {
  it("explains the quota", () => {
    expect(uploadProblem('new row violates row-level security policy "member storage quota" for table "objects"')).toMatch(/100 MB/);
  });
  it("explains the per-file limit", () => {
    expect(uploadProblem("The object exceeded the maximum allowed size")).toBe("That file is over the size limit.");
  });
  it("passes other errors through", () => {
    expect(uploadProblem("Network down")).toBe("Upload failed: Network down");
  });
});

describe("megabytes", () => {
  it("formats", () => {
    expect(megabytes(0)).toBe("0.0 MB");
    expect(megabytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(megabytes(42.4 * 1024 * 1024)).toBe("42 MB");
  });
});
