import { afterEach, describe, expect, it, vi } from "vitest";
import pagecrew from "./index";
import { ORIGIN_ID } from "./origin";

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

describe("JSX runtime", () => {
  const RUNTIME = "react/jsx-dev-runtime";
  const resolveId = pagecrew().resolveId as unknown as (
    id: string,
    importer?: string,
    options?: { ssr?: boolean },
  ) => string | undefined;

  it("is replaced in browser code", () => {
    expect(resolveId(RUNTIME, "/app/src/App.jsx", { ssr: false })).toBe(ORIGIN_ID);
  });

  it("is left alone in server code", () => {
    expect(resolveId(RUNTIME, "/app/src/App.jsx", { ssr: true })).toBeUndefined();
  });

  it("reaches the original from the replacement", () => {
    expect(resolveId(RUNTIME, ORIGIN_ID, { ssr: false })).toBeUndefined();
  });
});
