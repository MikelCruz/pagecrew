// Copied into .matrix/<combo>/ so that "vite" and "pagecrew" resolve from there.
import pagecrew from "pagecrew";
import { createServer, version } from "vite";

export { version };

export async function start() {
  const server = await createServer({
    root: import.meta.dirname,
    plugins: [pagecrew()],
    server: { host: "127.0.0.1" },
    logLevel: "error",
  });
  await server.listen();
  return { url: server.resolvedUrls.local[0], close: () => server.close() };
}
