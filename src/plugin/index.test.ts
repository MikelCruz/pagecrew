import { afterEach, describe, expect, it, vi } from "vitest";
import pagecrew from "./index";

function applies(command: "serve" | "build", isPreview = false): boolean {
  const apply = pagecrew().apply;
  if (typeof apply !== "function") throw new Error("apply must be a function");
  return apply({}, { command, isPreview, mode: "development" });
}

describe("pagecrew()", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("applies only to the dev server", () => {
    vi.stubEnv("VITEST", "");

    expect(pagecrew().name).toBe("pagecrew");
    expect(applies("serve")).toBe(true);
    expect(applies("serve", true)).toBe(false);
    expect(applies("build")).toBe(false);
  });

  it("stays off under Vitest", () => {
    vi.stubEnv("VITEST", "true");

    expect(applies("serve")).toBe(false);
  });
});
