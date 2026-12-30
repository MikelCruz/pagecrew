import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listServers, register, registryDir, type ServerEntry } from "./registry";

let base: string;
let dir: string;

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "pagecrew-registry-")));
  dir = join(base, "home");
  vi.stubEnv("PAGECREW_HOME", dir);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(base, { recursive: true, force: true });
});

const entry = (over: Partial<ServerEntry> = {}): ServerEntry => ({
  v: 1,
  root: base,
  port: 4000,
  pid: process.pid,
  token: "secret",
  ...over,
});

const mode = (path: string) => statSync(path).mode & 0o777;
const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid;
const plant = (name: string, content: unknown) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), typeof content === "string" ? content : JSON.stringify(content));
};

describe("registryDir", () => {
  it("prefers PAGECREW_HOME, then XDG_CACHE_HOME, then ~/.cache", () => {
    expect(registryDir({ PAGECREW_HOME: "/p", XDG_CACHE_HOME: "/x" }, "/h")).toBe("/p");
    expect(registryDir({ XDG_CACHE_HOME: "/x" }, "/h")).toBe("/x/pagecrew");
    expect(registryDir({}, "/h")).toBe("/h/.cache/pagecrew");
  });

  it("ignores empty variables and a relative XDG_CACHE_HOME", () => {
    expect(registryDir({ PAGECREW_HOME: "", XDG_CACHE_HOME: "" }, "/h")).toBe("/h/.cache/pagecrew");
    expect(registryDir({ XDG_CACHE_HOME: "cache" }, "/h")).toBe("/h/.cache/pagecrew");
  });
});

describe("register", () => {
  it("writes one private file in a private folder, with no leftovers", () => {
    register(entry());
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/\.json$/);
    expect(mode(dir)).toBe(0o700);
    expect(mode(join(dir, files[0]!))).toBe(0o600);
  });

  it("closes an existing folder that is too open", () => {
    mkdirSync(dir);
    chmodSync(dir, 0o777);
    register(entry());
    expect(mode(dir)).toBe(0o700);
  });

  it("refuses a folder that belongs to someone else", () => {
    mkdirSync(dir);
    vi.spyOn(process, "getuid").mockReturnValue(process.getuid!() + 1);
    expect(() => register(entry())).toThrow(/another user/);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("stores the root without symbolic links", () => {
    const real = join(base, "real");
    mkdirSync(real);
    symlinkSync(real, join(base, "link"));
    register(entry({ root: join(base, "link") }));
    expect(listServers()).toEqual([entry({ root: real })]);
  });

  it("keeps several servers of one process apart", () => {
    const removeOld = register(entry({ port: 4001 }));
    const removeNew = register(entry({ port: 4002 }));
    expect(listServers().map((s) => s.port).sort()).toEqual([4001, 4002]);
    removeOld();
    removeOld();
    expect(listServers().map((s) => s.port)).toEqual([4002]);
    removeNew();
    expect(readdirSync(dir)).toEqual([]);
  });

  it("removes its entry without throwing when the folder is gone", () => {
    const remove = register(entry());
    rmSync(dir, { recursive: true });
    expect(remove).not.toThrow();
  });
});

describe("listServers", () => {
  it("returns nothing, and creates nothing, without a folder", () => {
    expect(listServers()).toEqual([]);
    expect(existsSync(dir)).toBe(false);
  });

  it("drops and deletes the entry of a dead process", () => {
    register(entry({ pid: deadPid() }));
    register(entry());
    expect(listServers()).toEqual([entry()]);
    expect(readdirSync(dir)).toHaveLength(1);
  });

  it("counts a process it may not signal as alive", () => {
    register(entry());
    vi.spyOn(process, "kill").mockImplementation(() => {
      throw Object.assign(new Error("not permitted"), { code: "EPERM" });
    });
    expect(listServers()).toEqual([entry()]);
  });

  it("ignores broken and unknown files without deleting them", () => {
    const dead = deadPid();
    plant("half.json", '{"v":1,"root":"/a"');
    plant("null.json", "null");
    plant("future.json", { ...entry({ pid: dead }), v: 2 });
    plant("relative.json", entry({ root: "app" }));
    plant("port.json", entry({ port: 70000 }));
    plant("group.json", entry({ pid: 0 }));
    plant("huge.json", entry({ pid: 2 ** 40 }));
    plant("token.json", entry({ token: "" }));
    plant("notes.txt", "hello");
    mkdirSync(join(dir, "folder.json"));
    const before = readdirSync(dir);
    register(entry());
    expect(listServers()).toEqual([entry()]);
    expect(readdirSync(dir)).toEqual(expect.arrayContaining(before));
  });

  it("does not pass unknown fields on", () => {
    plant("extra.json", { ...entry(), extra: true });
    expect(listServers()).toEqual([entry()]);
  });

  it("ignores links and files of another user", () => {
    writeFileSync(join(base, "elsewhere"), JSON.stringify(entry()));
    mkdirSync(dir);
    symlinkSync(join(base, "elsewhere"), join(dir, "link.json"));
    expect(listServers()).toEqual([]);

    register(entry());
    vi.spyOn(process, "getuid").mockReturnValue(process.getuid!() + 1);
    expect(listServers()).toEqual([]);
  });

  it("does not throw when the folder is a file", () => {
    writeFileSync(dir, "");
    expect(listServers()).toEqual([]);
  });

  it("leaves the file readable as plain JSON", () => {
    register(entry());
    expect(JSON.parse(readFileSync(join(dir, readdirSync(dir)[0]!), "utf8"))).toEqual(entry());
  });
});
