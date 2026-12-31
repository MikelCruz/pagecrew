import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { isAbsolute } from "node:path";
import type { HookEvent, HookKind, Tool } from "../shared/types";

const HOST = "127.0.0.1";
const MAX_BODY = 8192;
const REQUEST_TIMEOUT_MS = 5_000;
const MAX_CONNECTIONS = 64;
const MIN_TOKEN_LENGTH = 32;
/** What closing may wait for an answer to the demo command to be sent. */
const CLOSE_GRACE_MS = 500;

const TOOLS: ReadonlySet<unknown> = new Set<Tool>(["Read", "Edit", "Write"]);
const TOOL_KINDS: ReadonlySet<unknown> = new Set<HookKind>(["pre", "post", "fail"]);
const STOP_KINDS: ReadonlySet<unknown> = new Set<HookKind>(["agent-stop", "session-stop", "session-end"]);

const isText = (value: unknown): value is string => typeof value === "string" && value !== "";

/** Builds an event from the known fields of `body`, or returns null if any of them is not valid. */
export function parseEvent(body: unknown): HookEvent | null {
  if (typeof body !== "object" || body === null) return null;
  const { v, kind, sessionId, cwd, tool, file, agentId, agentType, toolUseId } = body as Record<string, unknown>;

  const usesTool = TOOL_KINDS.has(kind);
  if (v !== 1 || !(usesTool || STOP_KINDS.has(kind))) return null;
  if (!isText(sessionId) || !isText(cwd)) return null;
  const event: HookEvent = { v, kind: kind as HookKind, sessionId, cwd };

  if (tool !== undefined || usesTool) {
    if (!TOOLS.has(tool)) return null;
    event.tool = tool as Tool;
  }
  if (file !== undefined || usesTool) {
    if (!isText(file) || !isAbsolute(file)) return null;
    event.file = file;
  }
  for (const [name, value] of Object.entries({ agentId, agentType, toolUseId })) {
    if (value === undefined) continue;
    if (typeof value !== "string") return null;
    event[name as "agentId" | "agentType" | "toolUseId"] = value;
  }
  return event;
}

const digest = (text: string) => createHash("sha256").update(text).digest();

/**
 * Reads the body, or returns null as soon as it goes over the limit. The rest is
 * discarded rather than cut, so that the client still gets its answer.
 */
function readBody(req: IncomingMessage): Promise<string | null> {
  if (Number(req.headers["content-length"]) > MAX_BODY) return Promise.resolve(null);

  return new Promise((resolve, reject) => {
    let chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY) {
        chunks.push(chunk);
      } else {
        chunks = [];
        resolve(null);
      }
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Listens for the hook and the demo command, on this machine only. Rejects if the
 * token is too short to be a secret, or if it cannot listen.
 */
export async function startReceiver(opts: {
  token: string;
  onEvent(e: HookEvent): void;
  onDemo(): Promise<{ ok: boolean; message: string }>;
}): Promise<{ port: number; close(): Promise<void> }> {
  if (opts.token.length < MIN_TOKEN_LENGTH) throw new Error("The receiver token is too short");
  const expected = digest(opts.token);

  // Digests have equal lengths, which timingSafeEqual requires.
  const isAuthorised = (token: unknown) => typeof token === "string" && timingSafeEqual(digest(token), expected);

  /** Answers to the demo command that have not been sent. */
  const answering = new Set<Promise<void>>();

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const answer = (status: number) => {
      if (req.readableEnded) return void res.writeHead(status).end();
      // Refused before reading it all. Closing now could reset the connection and lose
      // the answer, so send it at once and end when the rest has been discarded.
      res.writeHead(status, { "Content-Length": 0 }).flushHeaders();
      req.on("end", () => res.end()).resume();
    };

    // Browsers send Origin with every cross-site POST; the hook never does.
    if (req.headers.origin !== undefined) return answer(403);
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return answer(405);
    }
    if (!isAuthorised(req.headers["x-pagecrew-token"])) return answer(401);
    if (req.url !== "/event" && req.url !== "/demo") return answer(404);

    const body = await readBody(req);
    if (body === null) return answer(413);

    if (req.url === "/demo") {
      const sent = new Promise<void>((done) => res.once("close", done));
      answering.add(sent);
      void sent.then(() => answering.delete(sent));
      const { ok, message } = await opts.onDemo();
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok, message }));
      return;
    }

    const event = parseEvent(parseJson(body));
    if (!event) return answer(400);
    // Synchronous by contract, but TypeScript lets an async function through: without
    // the await, its rejection would end the Vite process.
    await opts.onEvent(event);
    answer(204);
  }

  const server = createServer(
    // Node checks the timeout every 30 s unless told otherwise.
    { requestTimeout: REQUEST_TIMEOUT_MS, connectionsCheckingInterval: 1_000 },
    (req, res) => {
      handle(req, res).catch(() => {
        // The client left, or a handler failed. Neither may reach the Vite process.
        if (!res.headersSent) res.writeHead(500).end();
      });
    },
  );

  // Keeps other local processes from using up the file descriptors of Vite.
  server.maxConnections = MAX_CONNECTIONS;

  await new Promise<void>((resolve, reject) => {
    // Stays attached: an unhandled "error" event would end the Vite process.
    server.on("error", reject);
    server.listen(0, HOST, resolve);
  });

  return {
    port: (server.address() as AddressInfo).port,
    close: () =>
      new Promise((resolve) => {
        // Closing twice reports an error, but the server is closed all the same.
        server.close(() => resolve());
        if (answering.size === 0) return server.closeAllConnections();
        // Who asked for the demo is told how it ended before being cut off.
        const cut = () => {
          clearTimeout(grace);
          server.closeAllConnections();
        };
        const grace = setTimeout(cut, CLOSE_GRACE_MS);
        void Promise.all(answering).then(cut);
      }),
  };
}
