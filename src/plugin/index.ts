import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import type { Plugin, ResolvedConfig, ViteDevServer } from "vite";
import type { HookEvent } from "../shared/types";
import { createCrew } from "./crew";
import { appFile, createDemo } from "./demo";
import { describeFile, hidesCreateElement, redirectCreateElement } from "./elements";
import { isRelevant, pagePath, realish } from "./filter";
import { createHold } from "./hold";
import { CLIENT_ID, ORIGIN_ID, ORIGIN_IMPORT } from "./origin";
import { startReceiver } from "./receiver";
import { register } from "./registry";

const SWEEP_MS = 5_000;

const apply: Plugin["apply"] = (_config, { command, isPreview }) =>
  command === "serve" && !isPreview && !process.env.VITEST;

const readBuilt = (name: string) => readFile(new URL(`./${name}`, import.meta.url), "utf8");

const toSlashes = (path: string) => path.replaceAll("\\", "/");

/**
 * Joins one server with the agents that work on its files and the tabs that show them.
 * Rejects, leaving nothing behind, if agents would not be able to reach it.
 */
async function connect(server: ViteDevServer) {
  // After a restart Vite reuses the server object for the new one, so keep what is needed.
  const { config, ws, watcher, environments } = server;
  const root = realish(config.root);
  const now = () => performance.now();

  /** Tabs where a cursor can be seen flying. */
  const watching = new WeakSet<object>();
  const crew = createCrew({
    now,
    toRelative: (file) => pagePath(root, file) ?? basename(file),
    onChange: (agents) => ws.send("pagecrew:state", { agents }),
  });
  const hold = createHold({
    now,
    canHold: () => [...ws.clients].some((client) => watching.has(client)),
    isLive: (agentId) => crew.snapshot().some(({ id }) => id === agentId),
  });

  // Vite 5 has a single graph. Files that were only watched have entries without id.
  const graph = environments?.client?.moduleGraph ?? server.moduleGraph;
  const inGraph = (file: string) => [...(graph.getModulesByFile(toSlashes(file)) ?? [])].some(({ id }) => id !== null);

  function onEvent(event: HookEvent): void {
    if (event.file === undefined) return void crew.apply(event);
    const file = realish(event.file);
    if (pagePath(root, file) === null || !isRelevant(file, root, inGraph)) return;

    const { kind, tool, toolUseId } = event;
    const view = crew.apply({ ...event, file });
    const isEdit = tool !== "Read" && toolUseId !== undefined;
    if (isEdit && kind !== "pre") hold.settled(file, toolUseId, kind === "fail");
    if (!view) return;
    hold.touch(file, view.id);
    if (isEdit && kind === "pre") hold.expect(file, view.id, view.seq, toolUseId);
  }

  // Straight to the crew: what goes through `onEvent` can hold back a save.
  const demo = createDemo({
    ask: () => ws.send("pagecrew:demo", {}),
    apply: crew.apply,
    toAbsolute: (file) => appFile(root, file),
  });
  ws.on("pagecrew:demo-files", (data) => demo.files(data?.files));

  ws.on("pagecrew:hello", (_data, client) => client.send("pagecrew:state", { agents: crew.snapshot() }));
  ws.on("pagecrew:status", (data, client) => {
    if (data?.visible === true && data.reduced === false) watching.add(client);
    else watching.delete(client);
  });
  ws.on("pagecrew:arrived", (data, client) => {
    if (watching.has(client) && typeof data?.id === "string" && Number.isInteger(data.seq)) hold.arrived(data.id, data.seq);
  });

  const token = randomBytes(32).toString("hex");
  const receiver = await startReceiver({
    token,
    onEvent,
    onDemo: demo.start,
  });
  let unregister: () => void;
  try {
    unregister = register({ v: 1, root, port: receiver.port, pid: process.pid, token });
  } catch (error) {
    await receiver.close();
    throw error;
  }
  const sweeper = setInterval(crew.sweep, SWEEP_MS).unref();

  // Every way to close a server closes its watcher. A restart does not call `server.close`,
  // and in middleware mode there is no HTTP server to listen to.
  const closeWatcher = watcher.close;
  watcher.close = async () => {
    clearInterval(sweeper);
    demo.stop();
    unregister();
    await Promise.all([closeWatcher.call(watcher), receiver.close()]);
  };

  return { hold };
}

/** Shows coding agents as live cursors on the Vite dev server. */
export default function pagecrew(): Plugin[] {
  let root = "";
  let logger: ResolvedConfig["logger"] | undefined;
  /** Files already said to get no frames. */
  const unread = new Set<string>();
  // On a restart the new server starts before the old one closes, with this same plugin. The
  // configuration tells them apart: the server object does not, since Vite reuses it.
  const connections = new WeakMap<ResolvedConfig, Awaited<ReturnType<typeof connect>>>();

  return [
    {
      name: "pagecrew",
      enforce: "pre",
      apply,
      configResolved(config) {
        logger = config.logger;
        // React notes the real path of each file, unless Vite keeps the links.
        root = toSlashes(config.resolve.preserveSymlinks ? config.root : realish(config.root));
      },
      async configureServer(server) {
        try {
          connections.set(server.config, await connect(server));
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          server.config.logger.warn(`[pagecrew] Agents will not be shown: ${reason}`);
        }
      },
      transformIndexHtml(_html, { server }) {
        if (!server || !connections.has(server.config)) return;
        const src = `${server.config.base}@id/${CLIENT_ID.replace("\0", "__x00__")}`;
        // Last, so that the app does not wait for it.
        return [{ tag: "script", attrs: { type: "module", src }, injectTo: "body" }];
      },
      async handleHotUpdate({ file, server }) {
        try {
          await connections.get(server.config)?.hold.wait(realish(file));
        } catch {
          // The cursor may come late. The change may not.
        }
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
        // Another query may ask for a part of the file, which is a module of its own.
        const part = query.split("&").filter((name) => name && !/^(t|v|import)(=|$)/.test(name)).join("&");
        const last = part ? `, ${JSON.stringify(`?${part}`)}` : "";
        // At the end, so the source map is still right too.
        const define = (output: string, description: object, readers: string, hidden: boolean) => {
          const added = [
            `import { defineFile as _pagecrewDefine } from ${JSON.stringify(ORIGIN_IMPORT)};`,
            `_pagecrewDefine(${JSON.stringify(file)}, ${JSON.stringify(description)}, { ${readers} }, ${hidden}${last});`,
          ];
          return { code: [output, ...added, ""].join("\n"), map: null };
        };
        try {
          let program: unknown;
          const parse = (source: string) => (program ??= this.parse(source));
          const hidden = hidesCreateElement(code, parse);
          const output = redirectCreateElement(code, file, parse) ?? code;
          // What was redirected keeps its place, so the tree of the input is still right.
          const { imports, ...description } = describeFile(output, parse(code));
          return define(output, description, imports.map((name) => `${name}: () => ${name}`).join(", "), hidden);
        } catch {
          // The app must load as it would without pagecrew.
          if (!unread.has(file)) {
            unread.add(file);
            logger?.warn(`[pagecrew] No frames for ${file}: it could not be read.`);
          }
          return define(code, { functions: {}, parts: {} }, "", true);
        }
      },
    },
  ];
}
