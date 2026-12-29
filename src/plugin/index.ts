import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { redirectCreateElement } from "./elements";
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
        const file = id.split("?")[0];
        if (options?.ssr || !/\.[jt]sx$/.test(file) || file.includes("/node_modules/")) return;
        const output = redirectCreateElement(code, file, (source) => this.parse(source));
        if (output !== undefined) return { code: output, map: null };
      },
    },
  ];
}
