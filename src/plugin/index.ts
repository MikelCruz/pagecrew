import type { Plugin } from "vite";

/** Shows coding agents as live cursors on the Vite dev server. */
export default function pagecrew(): Plugin {
  return {
    name: "pagecrew",
    apply: (_config, { command, isPreview }) =>
      command === "serve" && !isPreview && !process.env.VITEST,
  };
}
