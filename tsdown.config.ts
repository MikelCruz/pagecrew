import { defineConfig } from "tsdown";

export default defineConfig([
  {
    entry: {
      index: "src/plugin/index.ts",
      cli: "src/cli/index.ts",
    },
    format: "esm",
    platform: "node",
    target: "node20",
    fixedExtension: false,
    dts: true,
  },
  {
    // Run by Claude Code on every tool call: a single file that starts fast.
    entry: { hook: "src/hook/index.ts" },
    format: "esm",
    platform: "node",
    target: "node20",
    fixedExtension: false,
    dts: false,
  },
  {
    // Served to the browser as a single file with no imports.
    entry: { client: "src/client/index.ts" },
    format: "esm",
    platform: "browser",
    target: "es2022",
    fixedExtension: false,
    dts: false,
  },
  {
    // Served to the browser through Vite, which resolves React for it.
    entry: { runtime: "src/runtime/index.ts" },
    format: "esm",
    platform: "browser",
    target: "es2022",
    fixedExtension: false,
    dts: false,
  },
]);
