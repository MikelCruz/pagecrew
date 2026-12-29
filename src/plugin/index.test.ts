import { parseAst } from "vite";
import { afterEach, describe, expect, it, vi } from "vitest";
import pagecrew from "./index";
import { ORIGIN_ID } from "./origin";

function applies(command: "serve" | "build", isPreview = false): boolean {
  const answers = pagecrew().map(({ apply }) => {
    if (typeof apply !== "function") throw new Error("apply must be a function");
    return apply({}, { command, isPreview, mode: "development" });
  });
  if (new Set(answers).size !== 1) throw new Error("every plugin must apply at the same time");
  return answers[0];
}

describe("pagecrew()", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("applies only to the dev server", () => {
    vi.stubEnv("VITEST", "");

    expect(pagecrew().map(({ name }) => name)).toEqual(["pagecrew", "pagecrew:elements"]);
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
  const resolveId = pagecrew()[0].resolveId as unknown as (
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

describe("createElement", () => {
  const code = 'import { createElement } from "react";\ncreateElement("p");\n';
  const transform = (id: string, ssr = false) => {
    const plugin = pagecrew()[1].transform as unknown as (
      this: { parse: typeof parseAst },
      code: string,
      id: string,
      options: { ssr: boolean },
    ) => { code: string; map: null } | undefined;
    return plugin.call({ parse: parseAst }, code, id, { ssr });
  };

  it("is redirected in browser components, and the source map is kept", () => {
    expect(transform("/app/src/App.jsx")?.code).toContain('_pagecrewIn("/app/src/App.jsx"');
    expect(transform("/app/src/App.tsx?t=1")?.code).toContain('_pagecrewIn("/app/src/App.tsx"');
    expect(transform("/app/src/App.jsx")?.map).toBeNull();
  });

  it("is left alone in server code, other files and packages", () => {
    expect(transform("/app/src/App.jsx", true)).toBeUndefined();
    expect(transform("/app/src/app.js")).toBeUndefined();
    expect(transform("/app/node_modules/lib/Button.jsx")).toBeUndefined();
  });
});
