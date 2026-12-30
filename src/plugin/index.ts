import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { describeFile, hidesCreateElement, redirectCreateElement } from "./elements";
import { CLIENT_ID, ORIGIN_ID, ORIGIN_IMPORT } from "./origin";

const apply: Plugin["apply"] = (_config, { command, isPreview }) =>
  command === "serve" && !isPreview && !process.env.VITEST;

const readBuilt = (name: string) => readFile(new URL(`./${name}`, import.meta.url), "utf8");

/** Shows coding agents as live cursors on the Vite dev server. */
export default function pagecrew(): Plugin[] {
  let root = "";

  return [
    {
      name: "pagecrew",
      enforce: "pre",
      apply,
      configResolved(config) {
        root = config.root;
      },
      resolveId(id, importer, options) {
        if (options?.ssr) return;
        if (id === CLIENT_ID) return id;
        if (id === ORIGIN_IMPORT) return ORIGIN_ID;
        if (id === "react/jsx-dev-runtime" && importer !== ORIGIN_ID) return ORIGIN_ID;
      },
      async load(id) {
        if (id === CLIENT_ID) return readBuilt("client.js");
        if (id === ORIGIN_ID) {
          return (await readBuilt("runtime.js")).replace("__PAGECREW_ROOT__", () => JSON.stringify(root));
        }
      },
    },
    {
      name: "pagecrew:elements",
      enforce: "post", // After JSX is compiled, before Vite resolves the imports.
      apply,
      transform(code, id, options) {
        const [file, query = ""] = id.split("?");
        // With these, what comes is something about the file, such as its text.
        if (options?.ssr || /(^|&)(raw|url|worker|sharedworker)\b/.test(query)) return;
        if (file.startsWith("\0") || file.includes("/node_modules/")) return;
        if (!/\.[jt]sx$/.test(file) && !code.includes("jsxDEV(")) return; // MDX, for example.
        let program: unknown;
        const parse = (source: string) => (program ??= this.parse(source));
        const hidden = hidesCreateElement(code, parse);
        const output = redirectCreateElement(code, file, parse) ?? code;
        // What was redirected keeps its place, so the tree of the input is still right.
        const { imports, ...description } = describeFile(output, parse(code));
        const readers = imports.map((name) => `${name}: () => ${name}`).join(", ");
        // Another query may ask for a part of the file, which is a module of its own.
        const part = query.split("&").filter((name) => name && !/^(t|v|import)(=|$)/.test(name)).join("&");
        const last = part ? `, ${JSON.stringify(`?${part}`)}` : "";
        // At the end, so the source map is still right too.
        const added = [
          `import { defineFile as _pagecrewDefine } from ${JSON.stringify(ORIGIN_IMPORT)};`,
          `_pagecrewDefine(${JSON.stringify(file)}, ${JSON.stringify(description)}, { ${readers} }, ${hidden}${last});`,
        ];
        return { code: [output, ...added, ""].join("\n"), map: null };
      },
    },
  ];
}
