// Copied into .matrix/<combo>/ so that "vite" and "pagecrew" resolve from there.
import pagecrew from "pagecrew";
import { createServer, version } from "vite";

export { version };

/**
 * `plugin: false` serves the same app without pagecrew, from a cache of its own.
 * The rest is Vite configuration.
 */
export async function start({ plugin = true, server: serverOptions, ...config } = {}) {
  const server = await createServer({
    root: import.meta.dirname,
    cacheDir: plugin ? "node_modules/.vite" : "node_modules/.vite-plain",
    plugins: plugin ? [pagecrew()] : [],
    server: { host: "127.0.0.1", ...serverOptions },
    logLevel: "error",
    ...config,
  });
  if (!server.config.server.middlewareMode) await server.listen();
  return { url: server.resolvedUrls?.local[0], server, close: () => server.close() };
}
