import { readFile } from "node:fs/promises";
import type { Plugin } from "vite";
import { CLIENT_ID, ORIGIN_ID, originModule } from "./origin";

/** Shows coding agents as live cursors on the Vite dev server. */
export default function pagecrew(): Plugin {
  let root = "";

  return {
    name: "pagecrew",
    enforce: "pre",
    apply: (_config, { command, isPreview }) =>
      command === "serve" && !isPreview && !process.env.VITEST,
    configResolved(config) {
      root = config.root;
    },
    resolveId(id, importer, options) {
      if (options?.ssr) return;
      if (id === CLIENT_ID) return id;
      if (id === "react/jsx-dev-runtime" && importer !== ORIGIN_ID) return ORIGIN_ID;
    },
    load(id) {
      if (id === ORIGIN_ID) return originModule(root);
      if (id === CLIENT_ID) return readFile(new URL("./client.js", import.meta.url), "utf8");
    },
  };
}
