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

describe("app files", () => {
  const code = 'import { createElement } from "react";\ncreateElement("p");\n';
  const transform = (id: string, ssr = false, source = code) => {
    const plugin = pagecrew()[1].transform as unknown as (
      this: { parse: typeof parseAst },
      code: string,
      id: string,
      options: { ssr: boolean },
    ) => { code: string; map: null } | undefined;
    return plugin.call({ parse: parseAst }, source, id, { ssr });
  };

  it("say what they define, after their own code", () => {
    const source = 'export const A = () => null;';
    const output = transform("/app/src/A.jsx", false, source)!.code;
    expect(output.startsWith(`${source}\n`)).toBe(true);
    expect(output).toMatch(/_pagecrewDefine\("\/app\/src\/A.jsx", \{"functions":\{"[\w.]+":\[\]\},"parts":\{\}\}, \{  \}, false\);/);
    parseAst(output);
    const hides = 'import React from "react";\nconst { createElement } = React;';
    expect(transform("/app/src/A.jsx", false, hides)!.code).toContain("{  }, true);");
  });

  it("give a way to read each import they use", () => {
    const source = 'import { row, idle } from "./row.jsx";\nexport const A = () => row();';
    const output = transform("/app/src/A.jsx", false, source)!.code;
    expect(output).toContain("{ row: () => row }, false);");
    parseAst(output);
  });

  it("are left alone when something else than the module is asked for", () => {
    for (const query of ["raw", "url", "worker", "sharedworker", "t=1&raw", "import&raw"]) expect(transform(`/app/src/A.jsx?${query}`)).toBeUndefined();
    for (const query of ["t=1", "import", "v=1a&t=1"]) expect(transform(`/app/src/A.jsx?${query}`)).toBeDefined();
  });

  it("are modules of their own when a query asks for a part", () => {
    const last = (id: string) => transform(id)!.code.trimEnd().split("\n").at(-1);
    expect(last("/app/src/A.jsx?tsr-split=component&t=1")).toMatch(/^_pagecrewDefine\("\/app\/src\/A.jsx", .*false, "\?tsr-split=component"\);$/);
    expect(last("/app/src/A.jsx?t=1")).toMatch(/false\);$/);
    expect(transform("/app/src/A.jsx?tsr-split=component")!.code).toContain('_pagecrewIn("/app/src/A.jsx"');
  });

  it("can have another extension if they have compiled JSX", () => {
    const source = 'import { jsxDEV as _jsxDEV } from "react/jsx-dev-runtime";\nexport const A = () => _jsxDEV("p", {});';
    expect(transform("/app/src/page.mdx", false, source)?.code).toContain('_pagecrewDefine("/app/src/page.mdx"');
    expect(transform("\0virtual", false, source)).toBeUndefined();
    expect(transform("/app/node_modules/lib/index.js", false, source)).toBeUndefined();
  });

  it("have createElement redirected in browser components, and the source map is kept", () => {
    expect(transform("/app/src/App.jsx")?.code).toContain('_pagecrewIn("/app/src/App.jsx"');
    expect(transform("/app/src/App.tsx?t=1")?.code).toContain('_pagecrewIn("/app/src/App.tsx"');
    expect(transform("/app/src/App.jsx")?.map).toBeNull();
  });

  it("are left alone in server code, other files and packages", () => {
    expect(transform("/app/src/App.jsx", true)).toBeUndefined();
    expect(transform("/app/src/app.js")).toBeUndefined();
    expect(transform("/app/node_modules/lib/Button.jsx")).toBeUndefined();
  });
});

describe("a file the transform cannot handle", () => {
  it("is left as it is, without frames, with one warning", () => {
    const warnings: string[] = [];
    const plugins = pagecrew();
    const resolved = plugins[0].configResolved as unknown as (config: object) => void;
    resolved({ root: "/app", resolve: { preserveSymlinks: true }, logger: { warn: (text: string) => warnings.push(text) } });
    const transform = plugins[1].transform as unknown as (
      this: { parse: typeof parseAst },
      code: string,
      id: string,
    ) => { code: string };
    const source = `export const total = ${Array(20_000).fill("1").join(" + ")};`;

    for (let run = 0; run < 2; run++) {
      const { code } = transform.call({ parse: parseAst }, source, "/app/src/Sum.tsx");
      expect(code.startsWith(source)).toBe(true);
      expect(code).toContain('_pagecrewDefine("/app/src/Sum.tsx", {"functions":{},"parts":{}}, {  }, true);');
    }
    expect(warnings).toEqual(["[pagecrew] No frames for /app/src/Sum.tsx: it could not be read."]);
  });
});
