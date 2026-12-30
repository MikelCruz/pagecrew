import { request, type OutgoingHttpHeaders, type ServerOptions } from "node:http";
import { connect, Server, type AddressInfo, type Socket } from "node:net";
import { networkInterfaces } from "node:os";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HookEvent } from "../shared/types";
import { parseEvent, startReceiver } from "./receiver";

// Divides the time limits the receiver asks for, so that they can be tested quickly.
const clock = vi.hoisted(() => ({ speed: 1 }));
vi.mock("node:http", async (importOriginal) => {
  const http = await importOriginal<typeof import("node:http")>();
  const faster = (ms?: number) => ms && ms / clock.speed;
  return {
    ...http,
    createServer: (options: ServerOptions, listener: Parameters<typeof http.createServer>[1]) =>
      http.createServer(
        {
          ...options,
          requestTimeout: faster(options.requestTimeout),
          connectionsCheckingInterval: faster(options.connectionsCheckingInterval),
        },
        listener,
      ),
  };
});

const TOKEN = "a".repeat(64);
const event: HookEvent = {
  v: 1,
  kind: "pre",
  sessionId: "s1",
  cwd: "/app",
  tool: "Edit",
  file: "/app/src/A.tsx",
  agentId: "a1",
  agentType: "Explore",
  toolUseId: "t1",
};

const onEvent = vi.fn<(e: HookEvent) => void>();
const onDemo = vi.fn<() => Promise<{ ok: boolean; message: string }>>();
let receiver: Awaited<ReturnType<typeof startReceiver>>;

beforeEach(async () => {
  onEvent.mockReset();
  onDemo.mockReset().mockResolvedValue({ ok: true, message: "running" });
  receiver = await startReceiver({ token: TOKEN, onEvent, onDemo });
});

afterEach(() => receiver.close());

interface Options {
  method?: string;
  path?: string;
  headers?: OutgoingHttpHeaders;
  body?: string;
  chunked?: boolean;
}

function send({ method = "POST", path = "/event", headers, body = "", chunked }: Options = {}) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request(
      {
        host: "127.0.0.1",
        port: receiver.port,
        method,
        path,
        agent: false,
        headers: {
          ...(headers ?? { "x-pagecrew-token": TOKEN }),
          ...(chunked ? { "transfer-encoding": "chunked" } : { "content-length": Buffer.byteLength(body) }),
        },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => resolve({ status: res.statusCode!, body: text }));
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

const status = async (options?: Options) => (await send(options)).status;
const valid = JSON.stringify(event);
const auth = { "x-pagecrew-token": TOKEN };

/** Opens a raw connection and returns what the server sends until it closes or `until` matches. */
function raw(text: string, until: RegExp) {
  return new Promise<string>((resolve, reject) => {
    const socket = connect(receiver.port, "127.0.0.1", () => socket.write(text));
    let received = "";
    socket.on("data", (chunk) => {
      received += chunk;
      if (until.test(received)) {
        socket.destroy();
        resolve(received);
      }
    });
    socket.on("close", () => resolve(received));
    socket.on("error", reject);
  });
}

describe("POST /event", () => {
  it("passes a valid event on and answers 204", async () => {
    expect(await send({ body: valid })).toEqual({ status: 204, body: "" });
    expect(onEvent.mock.calls).toEqual([[event]]);
  });

  it("does not pass unknown fields on", async () => {
    expect(await status({ body: JSON.stringify({ ...event, content: "secret" }) })).toBe(204);
    expect(onEvent.mock.calls).toEqual([[event]]);
  });

  it.each([
    ["no token", {}],
    ["an empty token", { "x-pagecrew-token": "" }],
    ["a wrong token", { "x-pagecrew-token": "b".repeat(64) }],
    ["a token of another length", { "x-pagecrew-token": "a" }],
    ["the token twice", { "x-pagecrew-token": [TOKEN, TOKEN] }],
  ])("answers 401 with %s", async (_, headers) => {
    expect(await status({ headers, body: valid })).toBe(401);
    expect(onEvent).not.toHaveBeenCalled();
  });

  it.each(["http://evil.test", "http://localhost:5173", "null", ""])("answers 403 with Origin %j", async (origin) => {
    expect(await status({ headers: { ...auth, origin }, body: valid })).toBe(403);
    expect(onEvent).not.toHaveBeenCalled();
  });

  it("does not open itself to preflight requests", async () => {
    expect(await status({ method: "OPTIONS", headers: { origin: "http://evil.test" } })).toBe(403);
  });

  it("answers 405 to other methods", async () => {
    expect(await status({ method: "GET" })).toBe(405);
    expect(await status({ method: "PUT", body: valid })).toBe(405);
  });

  it("answers 404 to other paths, only with the token", async () => {
    expect(await status({ path: "/other" })).toBe(404);
    expect(await status({ path: "/other", headers: {} })).toBe(401);
  });

  it("checks origin, method, token and path before the size", async () => {
    const body = "x".repeat(20_000);
    expect(await status({ method: "PUT", headers: { origin: "null" }, body })).toBe(403);
    expect(await status({ method: "PUT", headers: {}, body })).toBe(405);
    expect(await status({ headers: {}, body })).toBe(401);
    expect(await status({ path: "/other", body })).toBe(404);
  });

  it("answers an unauthorised request without waiting for its body", async () => {
    const answer = await raw("POST /event HTTP/1.1\r\nHost: x\r\nContent-Length: 1000\r\n\r\n", /\r\n\r\n/);
    expect(answer).toMatch(/^HTTP\/1\.1 401 /);
  });

  it.each([
    [401, ""],
    [413, `x-pagecrew-token: ${TOKEN}\r\n`],
  ])("answers %i at once, but takes the whole body before closing", async (code, headers) => {
    // Closing with unread data resets the connection, and the client may lose the answer.
    const socket = connect(receiver.port, "127.0.0.1");
    let received = "";
    let ended = false;
    socket.on("data", (chunk) => (received += chunk));
    socket.on("end", () => (ended = true));
    socket.on("error", () => {});
    socket.write(`POST /event HTTP/1.1\r\nHost: x\r\nConnection: close\r\n${headers}Content-Length: 9000\r\n\r\n`);
    await vi.waitFor(() => expect(received).toMatch(/\r\n\r\n$/));
    expect(received.slice(9, 12)).toBe(String(code));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ended).toBe(false);
    socket.write("x".repeat(9000));
    await vi.waitFor(() => expect(ended).toBe(true));
  });

  it.each([false, true])("limits the body to 8192 bytes (chunked: %s)", async (chunked) => {
    const padded = (size: number) => valid + " ".repeat(size - Buffer.byteLength(valid));
    expect(await status({ body: padded(8192), chunked })).toBe(204);
    expect(await status({ body: padded(8193), chunked })).toBe(413);
    expect(await status({ body: padded(5_000_000), chunked })).toBe(413);
    expect(onEvent).toHaveBeenCalledTimes(1);
  });

  it("counts bytes, not characters", async () => {
    expect(await status({ body: JSON.stringify({ ...event, x: "ñ".repeat(4100) }), chunked: true })).toBe(413);
  });

  it.each(["", "{", "null", "[]", '"text"', JSON.stringify({ ...event, v: 2 })])("answers 400 to %s", async (body) => {
    expect(await status({ body })).toBe(400);
    expect(onEvent).not.toHaveBeenCalled();
  });

  it("answers 500 when the handler throws, and keeps working", async () => {
    onEvent.mockImplementationOnce(() => {
      throw new Error("/private/path");
    });
    expect(await send({ body: valid })).toEqual({ status: 500, body: "" });
    expect(await status({ body: valid })).toBe(204);
  });

  it("answers 500 when the handler turns out to be async and rejects", async () => {
    onEvent.mockImplementationOnce(async () => {
      throw new Error("late");
    });
    expect(await send({ body: valid })).toEqual({ status: 500, body: "" });
    expect(await status({ body: valid })).toBe(204);
  });

  it("survives a client that leaves halfway", async () => {
    await new Promise<void>((resolve) => {
      const socket = connect(receiver.port, "127.0.0.1", () => {
        socket.write(`POST /event HTTP/1.1\r\nHost: x\r\nx-pagecrew-token: ${TOKEN}\r\nContent-Length: 500\r\n\r\n{`, () =>
          socket.destroy(),
        );
      });
      socket.on("close", () => resolve());
    });
    expect(await status({ body: valid })).toBe(204);
    expect(onEvent).toHaveBeenCalledTimes(1);
  });
});

describe("POST /demo", () => {
  it.each([true, false])("answers 200 with the result when ok is %s", async (ok) => {
    onDemo.mockResolvedValue({ ok, message: "hello" });
    const answer = await send({ path: "/demo" });
    expect(answer.status).toBe(200);
    expect(JSON.parse(answer.body)).toEqual({ ok, message: "hello" });
    expect(onEvent).not.toHaveBeenCalled();
  });

  it("has the same protection as /event", async () => {
    expect(await status({ path: "/demo", headers: {} })).toBe(401);
    expect(await status({ path: "/demo", headers: { ...auth, origin: "null" } })).toBe(403);
    expect(await status({ path: "/demo", method: "GET" })).toBe(405);
    expect(await status({ path: "/demo", body: "x".repeat(8193) })).toBe(413);
    expect(onDemo).not.toHaveBeenCalled();
  });

  it("answers 500 when the demo fails, and keeps working", async () => {
    onDemo.mockRejectedValueOnce(new Error("boom"));
    expect(await send({ path: "/demo" })).toEqual({ status: 500, body: "" });
    expect(await status({ path: "/demo" })).toBe(200);
  });
});

describe("network", () => {
  const refused = (host: string) =>
    new Promise<boolean>((resolve) => {
      const socket = connect({ port: receiver.port, host, timeout: 1000 });
      const done = (value: boolean) => {
        socket.destroy();
        resolve(value);
      };
      socket.on("connect", () => done(false));
      socket.on("error", () => done(true));
      socket.on("timeout", () => done(true));
    });

  it("binds to 127.0.0.1", async () => {
    const listen = vi.spyOn(Server.prototype, "listen");
    const other = await startReceiver({ token: TOKEN, onEvent, onDemo });
    const server = listen.mock.contexts[0] as Server;
    listen.mockRestore();
    expect((server.address() as AddressInfo).address).toBe("127.0.0.1");
    await other.close();
  });

  it("cuts requests that never finish", async () => {
    await receiver.close();
    clock.speed = 50;
    try {
      receiver = await startReceiver({ token: TOKEN, onEvent, onDemo });
    } finally {
      clock.speed = 1;
    }
    const head = "POST /event HTTP/1.1\r\nHost: x\r\nContent-Length: 500\r\n";
    const never = /$^/;
    const answers = await Promise.all([
      raw("POST /ev", never),
      raw(`${head}x-pagecrew-token: ${TOKEN}\r\n\r\n{`, never),
      raw(`${head}\r\n{`, never),
    ]);
    expect(answers.map((answer) => answer.slice(9, 12))).toEqual(["408", "408", "401"]);
    expect(onEvent).not.toHaveBeenCalled();
  }, 2000);

  it("limits open connections, and recovers when they close", async () => {
    const sockets: Socket[] = [];
    const open = () =>
      new Promise<Socket>((resolve, reject) => {
        const socket = connect(receiver.port, "127.0.0.1", () => resolve(socket));
        socket.on("error", reject);
        sockets.push(socket);
      });
    try {
      for (let i = 0; i < 64; i++) await open();
      const extra = await open();
      extra.on("error", () => {});
      await new Promise<void>((resolve) => extra.on("close", () => resolve()).resume());
    } finally {
      for (const socket of sockets) socket.destroy();
    }
    await vi.waitFor(async () => expect(await status({ body: valid })).toBe(204));
  }, 2000);

  it.each(["", "a".repeat(31)])("refuses to start with the weak token %j", async (token) => {
    const starting = startReceiver({ token, onEvent, onDemo });
    starting.then((started) => started.close(), () => {});
    await expect(starting).rejects.toThrow(/token/);
  });

  it("listens on 127.0.0.1 only", async () => {
    expect(await refused("127.0.0.1")).toBe(false);
    const others = Object.values(networkInterfaces()).flatMap((list) => list ?? []);
    for (const { address, family } of others) {
      if (family === "IPv4" && address !== "127.0.0.1") expect(await refused(address)).toBe(true);
    }
    expect(await refused("::1")).toBe(true);
  });

  it("closes with idle and hung connections, and twice", async () => {
    const open = (text: string) =>
      new Promise<{ closed: Promise<void> }>((resolve) => {
        const socket = connect(receiver.port, "127.0.0.1", () => {
          socket.write(text);
          // Give the server time to accept the connection.
          setTimeout(() => resolve({ closed }), 50);
        });
        socket.on("error", () => {});
        const closed = new Promise<void>((done) => socket.on("close", () => done()));
      });
    const head = `POST /event HTTP/1.1\r\nHost: x\r\nx-pagecrew-token: ${TOKEN}\r\nContent-Length: 500\r\n\r\n`;
    const sockets = [await open(""), await open("POST /ev"), await open(`${head}{`)];
    await receiver.close();
    await Promise.all(sockets.map((socket) => socket.closed));
    await receiver.close();
  }, 2000);

  it("closes while a demo is pending", async () => {
    onDemo.mockReturnValue(new Promise(() => {}));
    const pending = send({ path: "/demo" }).catch(() => "cut");
    await vi.waitFor(() => expect(onDemo).toHaveBeenCalled());
    await receiver.close();
    expect(await pending).toBe("cut");
  }, 2000);
});

describe("parseEvent", () => {
  const { tool, file, agentId, agentType, toolUseId, ...bare } = event;

  it("builds a new object from the known fields", () => {
    const body = { ...event, content: "secret" };
    expect(parseEvent(body)).toEqual(event);
    expect(parseEvent(body)).not.toBe(body);
  });

  it.each(["agent-stop", "session-stop", "session-end"] as const)("needs no tool or file for %s", (kind) => {
    expect(parseEvent({ ...bare, kind })).toStrictEqual({ ...bare, kind });
  });

  it.each(["pre", "post", "fail"] as const)("needs a tool and an absolute file for %s", (kind) => {
    expect(parseEvent({ ...bare, kind, tool, file })).toStrictEqual({ ...bare, kind, tool, file });
    expect(parseEvent({ ...bare, kind, tool })).toBeNull();
    expect(parseEvent({ ...bare, kind, file })).toBeNull();
    expect(parseEvent({ ...bare, kind, tool, file: "src/A.tsx" })).toBeNull();
    expect(parseEvent({ ...bare, kind, tool: "Bash", file })).toBeNull();
  });

  it.each([
    { v: "1" },
    { kind: "toString" },
    { sessionId: "" },
    { sessionId: 1 },
    { cwd: undefined },
    { file: ["/app/a.tsx"] },
    { agentId: {} },
    { agentType: 3 },
    { toolUseId: null },
  ])("rejects %j", (change) => {
    expect(parseEvent({ ...event, ...change })).toBeNull();
  });
});
