import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { demo } from "./demo";

const NO_SERVER = "No running Vite server with pagecrew found here. Start your dev server first.\n";

let base: string;
let home: string;
let servers: Server[];
let asked: string[];
let count = 0;

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "pagecrew-cli-demo-")));
  home = join(base, "home");
  mkdirSync(home);
  vi.stubEnv("PAGECREW_HOME", home);
  servers = [];
  asked = [];
});
afterEach(() => {
  for (const server of servers) {
    server.closeAllConnections();
    server.close();
  }
  vi.unstubAllEnvs();
  rmSync(base, { recursive: true, force: true });
});

function entry(root: string, port: number, pid = process.pid): void {
  mkdirSync(join(base, root), { recursive: true });
  const data = { v: 1, root: join(base, root), port, pid, token: "a".repeat(64) };
  writeFileSync(join(home, `${++count}.json`), JSON.stringify(data));
}

/** A stub server of a root. Without a body it never answers. */
async function stub(name: string, body?: string | object, root = "app"): Promise<number> {
  const server = createServer((_req, res) => {
    asked.push(name);
    if (body !== undefined) res.end(typeof body === "string" ? body : JSON.stringify(body));
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  entry(root, port);
  return port;
}

async function cli(cwd = "app") {
  let out = "";
  let err = "";
  mkdirSync(join(base, cwd), { recursive: true });
  const code = await demo({
    cwd: join(base, cwd),
    hookPath: "",
    isTTY: false,
    out: (text) => (out += `${text}\n`),
    err: (text) => (err += `${text}\n`),
    confirm: async () => false,
  });
  return { code, out, err };
}

const yes = { ok: true, message: "yes" };
const no = { ok: false, message: "no" };

describe("demo", () => {
  it("starts with one ok among refusals, without waiting for one that hangs", async () => {
    await stub("refuses", no);
    await stub("hangs");
    await stub("starts", yes);
    const from = performance.now();

    expect(await cli()).toEqual({ code: 0, out: "yes\n", err: "" });
    expect(performance.now() - from).toBeLessThan(2_000);
  });

  it("says what a server refused with, ignoring one that answers nonsense", async () => {
    await stub("nonsense", "not json");
    await stub("refuses", no);

    expect(await cli()).toEqual({ code: 1, out: "", err: "no\n" });
  });

  it("counts a server that is gone as not there, and drops the entry of a dead one", async () => {
    const port = await stub("closed", yes);
    servers.pop()!.close();
    const dead = spawnSync(process.execPath, ["-e", ""]).pid;
    entry("app", port, dead);

    expect(await cli()).toEqual({ code: 1, out: "", err: NO_SERVER });
    expect(readdirSync(home)).toHaveLength(1);
  });

  it("prefers the servers whose root contains the folder", async () => {
    await stub("above", yes, "app");
    await stub("below", yes, "app/src/nested");

    expect(await cli("app/src")).toMatchObject({ code: 0 });
    expect(asked).toEqual(["above"]);
  });

  it("asks those below only if none contains the folder", async () => {
    await stub("one", no, "mono/one");
    await stub("two", yes, "mono/two");
    await stub("elsewhere", yes, "other");

    expect(await cli("mono")).toMatchObject({ code: 0 });
    expect(asked.sort()).toEqual(["one", "two"]);
  });
});
