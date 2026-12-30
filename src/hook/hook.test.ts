import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer, type IncomingHttpHeaders, type RequestListener } from "node:http";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startReceiver } from "../plugin/receiver";
import { register } from "../plugin/registry";
import type { HookEvent } from "../shared/types";

const HOOK = fileURLToPath(new URL("../../dist/hook.js", import.meta.url));
const TOKEN = "0123456789abcdef0123456789abcdef";
// The deadline of 300 ms plus what Node takes to start.
const LIMIT_MS = 600;

let base: string;
let root: string;
let home: string;
let cleanups: (() => unknown)[];

beforeAll(() => {
  if (!existsSync(HOOK)) throw new Error("dist/hook.js is missing: run `npm run build` first");
});

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "pagecrew-hook-")));
  root = join(base, "app");
  home = join(base, "home");
  mkdirSync(root);
  mkdirSync(home, { mode: 0o700 });
  vi.stubEnv("PAGECREW_HOME", home);
  cleanups = [];
});

afterEach(async () => {
  for (const cleanup of cleanups) await cleanup();
  vi.unstubAllEnvs();
  rmSync(base, { recursive: true, force: true });
});

const input = (over: Record<string, unknown> = {}) => ({
  hook_event_name: "PreToolUse",
  session_id: "s1",
  transcript_path: "/secret/transcript.jsonl",
  cwd: root,
  tool_name: "Edit",
  tool_input: { file_path: join(root, "Card.tsx"), old_string: "SECRET-OLD", new_string: "SECRET-NEW" },
  tool_use_id: "t1",
  agent_id: "a1",
  agent_type: "Explore",
  ...over,
});

interface Run {
  code: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  ms: number;
}

/** Runs the built hook, or other Node arguments. Without `stdin`, its input is left open and silent. */
function run(stdin?: string, env: Record<string, string> = {}, args = [HOOK]): Promise<Run> {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const child = spawn(process.execPath, args, {
      cwd: base,
      env: { PATH: process.env.PATH, HOME: base, PAGECREW_HOME: home, ...env },
    });
    let ms = 0;
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    // The hook may exit before it has read everything.
    child.stdin.on("error", () => {});
    child.on("error", reject);
    child.on("exit", () => (ms = performance.now() - started));
    child.on("close", (code, signal) => resolve({ code, signal, stdout, stderr, ms }));
    if (stdin !== undefined) child.stdin.end(stdin);
  });
}

/** Environment that loads `code` before the hook. The code can leave notes in the file `NOTES`. */
const preload = (code: string) => ({
  NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(code)}`,
  NOTES: join(base, "notes"),
});

const notes = () => (existsSync(join(base, "notes")) ? readFileSync(join(base, "notes"), "utf8") : "");

function expectSilent(result: Run): void {
  expect(result).toMatchObject({ code: 0, signal: null, stdout: "", stderr: "" });
  expect(result.ms).toBeLessThan(LIMIT_MS);
}

async function listen(server: Server): Promise<number> {
  const sockets = new Set<{ destroy(): void }>();
  server.on("connection", (socket) => sockets.add(socket));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(() => {
    for (const socket of sockets) socket.destroy();
    return new Promise((resolve) => server.close(resolve));
  });
  return (server.address() as AddressInfo).port;
}

const announce = (port: number, at = root, pid = process.pid) =>
  register({ v: 1, root: at, port, pid, token: TOKEN });

interface Received {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders;
  body: string;
}

/** Starts a server that records its requests, and announces it. */
async function record(at = root, answer: RequestListener = (_req, res) => res.writeHead(204).end()) {
  const received: Received[] = [];
  const server = createHttpServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      received.push({ method: req.method, url: req.url, headers: req.headers, body });
      answer(req, res);
    });
  });
  announce(await listen(server), at);
  return received;
}

/** Starts a server that only does `onSocket` with each connection, and announces it as `pid`. */
async function accept(onSocket: (socket: Socket) => void, pid = process.pid) {
  const seen = { connections: 0 };
  const server = createServer((socket) => {
    seen.connections++;
    socket.on("error", () => {});
    onSocket(socket);
  });
  announce(await listen(server), root, pid);
  return seen;
}

const hang = () => accept((socket) => socket.resume());

describe("dist/hook.js", () => {
  const edit = () => ({
    v: 1,
    kind: "pre",
    sessionId: "s1",
    cwd: root,
    tool: "Edit",
    file: join(root, "Card.tsx"),
    agentId: "a1",
    agentType: "Explore",
    toolUseId: "t1",
  });

  it("is a single file that only imports from Node", () => {
    const code = readFileSync(HOOK, "utf8");
    const imports = [...code.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g)].map((match) => match[1]);
    expect(imports).not.toEqual([]);
    expect(imports.filter((name) => !name.startsWith("node:"))).toEqual([]);
  });

  it("reaches the real receiver", async () => {
    const events: HookEvent[] = [];
    const receiver = await startReceiver({
      token: TOKEN,
      onEvent: (e) => void events.push(e),
      onDemo: async () => ({ ok: true, message: "" }),
    });
    cleanups.push(() => receiver.close());
    announce(receiver.port);

    expectSilent(await run(JSON.stringify(input())));
    expect(events).toEqual([edit()]);
  });

  // Exact, so that contents, transcripts or anything new cannot get out unnoticed.
  function expectOnly(received: Received[], event: Record<string, unknown>): void {
    expect(received).toHaveLength(1);
    const { method, url, headers, body } = received[0];
    expect({ method, url }).toEqual({ method: "POST", url: "/event" });
    expect(JSON.parse(body)).toEqual(event);
    expect(headers).toEqual({
      host: expect.stringMatching(/^127\.0\.0\.1:\d+$/),
      connection: expect.stringMatching(/^(close|keep-alive)$/),
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(body)),
      "x-pagecrew-token": TOKEN,
    });
  }

  it.each([
    ["Edit", {}, {}],
    [
      "Write",
      { tool_name: "Write", tool_input: { file_path: "Card.tsx", content: "SECRET" } },
      { tool: "Write" },
    ],
    [
      "Read",
      { hook_event_name: "PostToolUse", tool_name: "Read", tool_response: { content: "SECRET" } },
      { tool: "Read", kind: "post" },
    ],
  ])("sends only the event of %s, without contents or transcript", async (_tool, over, expected) => {
    const received = await record();
    expectSilent(await run(JSON.stringify(input(over))));
    expectOnly(received, { ...edit(), ...expected });
  });

  it.each([
    ["Stop", {}, { kind: "session-stop" }],
    ["SubagentStop", { agent_id: "a1", agent_type: "Explore" }, { kind: "agent-stop", agentId: "a1", agentType: "Explore" }],
    ["SessionEnd", { reason: "other" }, { kind: "session-end" }],
  ])("sends %s, which has no file", async (name, over, expected) => {
    const received = await record();
    const stdin = {
      hook_event_name: name,
      session_id: "s1",
      transcript_path: "/secret/transcript.jsonl",
      last_assistant_message: "SECRET",
      cwd: root,
      ...over,
    };
    expectSilent(await run(JSON.stringify(stdin)));
    expectOnly(received, { v: 1, sessionId: "s1", cwd: root, ...expected });
  });

  it("sends nothing to an unrelated project", async () => {
    const other = await record(join(base, "app-2"));
    const own = await record();
    expectSilent(await run(JSON.stringify(input())));
    expect(own).toHaveLength(1);
    expect(other).toEqual([]);
  });

  it("does not hand the event to a proxy", async ({ skip }) => {
    const proxied: unknown[] = [];
    const port = await listen(
      createHttpServer((req, res) => {
        proxied.push(req.url);
        res.end();
      }),
    );
    const proxy = `http://127.0.0.1:${port}`;
    const env = { NODE_USE_ENV_PROXY: "1", HTTP_PROXY: proxy, http_proxy: proxy };

    // Older versions of Node ignore these variables, and the test would prove nothing.
    await run("", env, ["-e", 'require("node:http").get("http://127.0.0.1:1/").on("error", () => {})']);
    skip(proxied.length === 0, "this version of Node does not take a proxy from the environment");
    proxied.length = 0;

    const received = await record();
    expectSilent(await run(JSON.stringify(input()), env));
    expect(received).toHaveLength(1);
    expect(proxied).toEqual([]);
  });
});

describe("dist/hook.js never gets in the way", () => {
  it("without servers", async () => {
    expectSilent(await run(JSON.stringify(input())));
  });

  it("without a registry", async () => {
    expectSilent(await run(JSON.stringify(input()), { PAGECREW_HOME: join(base, "missing") }));
  });

  it("with a registry that is a file, or full of rubbish", async () => {
    const file = join(base, "file");
    writeFileSync(file, "");
    expectSilent(await run(JSON.stringify(input()), { PAGECREW_HOME: file }));
    writeFileSync(join(home, "broken.json"), "{");
    mkdirSync(join(home, "folder.json"));
    expectSilent(await run(JSON.stringify(input())));
  });

  it("with the entry of a dead process", async () => {
    const pid = spawnSync(process.execPath, ["-e", ""]).pid;
    // Something else listens on its port by now, and must not be contacted.
    const seen = await accept((socket) => socket.destroy(), pid);
    expect(readdirSync(home)).toHaveLength(1);
    expectSilent(await run(JSON.stringify(input())));
    expect(readdirSync(home)).toEqual([]);
    expect(seen.connections).toBe(0);
  });

  it("with a live process whose port is closed", async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    await new Promise((resolve) => server.close(resolve));
    announce(port);
    const received = await record();

    const noteSocketErrors = `
      import { appendFileSync } from "node:fs";
      import { Socket } from "node:net";
      const { emit } = Socket.prototype;
      Socket.prototype.emit = function (name, ...args) {
        if (name === "error") appendFileSync(process.env.NOTES, args[0].code + " " + args[0].port);
        return emit.call(this, name, ...args);
      };`;
    expectSilent(await run(JSON.stringify(input()), preload(noteSocketErrors)));
    expect(notes()).toBe(`ECONNREFUSED ${port}`);
    expect(received).toHaveLength(1);
  });

  it("with a server that never answers", async () => {
    const hung = await hang();
    expectSilent(await run(JSON.stringify(input())));
    expect(hung.connections).toBe(1);
  });

  it("with a hung server, which does not keep the event from the others", async () => {
    const before = await hang();
    const received = await record();
    const after = await hang();
    expectSilent(await run(JSON.stringify(input())));
    expect(received).toHaveLength(1);
    expect([before.connections, after.connections]).toEqual([1, 1]);
  });

  it("with a server that resets the connection", async () => {
    const seen = await accept((socket) => socket.resetAndDestroy());
    expectSilent(await run(JSON.stringify(input())));
    expect(seen.connections).toBe(1);
  });

  it("with a server that answers something that is not HTTP", async () => {
    const seen = await accept((socket) => socket.end("nonsense\r\n\r\n"));
    expectSilent(await run(JSON.stringify(input())));
    expect(seen.connections).toBe(1);
  });

  it("with a server that refuses the event, or never ends its answer", async () => {
    const refused = await record(root, (_req, res) => res.writeHead(401).end("no"));
    const endless = await record(root, (_req, res) => void res.writeHead(200).write("more"));
    expectSilent(await run(JSON.stringify(input())));
    expect([refused.length, endless.length]).toEqual([1, 1]);
  });

  it.each([
    ["empty input", ""],
    ["broken JSON", '{"hook_event_name": "PreToolUse",'],
    ["JSON that is not an object", "null"],
    ["JSON nested too deeply", "[".repeat(200_000)],
  ])("with %s", async (_name, stdin) => {
    const received = await record();
    expectSilent(await run(stdin));
    expect(received).toEqual([]);
  });

  it("with an input that never ends", async () => {
    const received = await record();
    expectSilent(await run());
    expect(received).toEqual([]);
  });

  it("with a Write of 5 MB", async () => {
    const received = await record();
    const content = "é".repeat(2.5 * 1024 * 1024);
    const stdin = JSON.stringify(input({ tool_name: "Write", tool_input: { file_path: join(root, "x.ts"), content } }));
    expectSilent(await run(stdin));
    expect(received).toHaveLength(1);
    expect(received[0].body.length).toBeLessThan(1_000);
  });

  it.each([
    ["an uncaught error", "throw new Error('late')"],
    ["an unhandled rejection", "Promise.reject(new Error('late'))"],
  ])("with %s outside its own code", async (_name, code) => {
    // It fails while the hook waits for its input.
    const failLate = `
      import { writeFileSync } from "node:fs";
      setTimeout(() => {
        writeFileSync(process.env.NOTES, "failed");
        ${code};
      }, 150);`;
    expectSilent(await run(undefined, preload(failLate)));
    // Without this, a failure that never happened would look the same.
    expect(notes()).toBe("failed");
  });
});
