import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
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
import { dirname, join, sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isYes, run, type CliIo } from "./run";
import { addHooks, commandFor, removeHooks } from "./settings";

// The real code, so that a test can make it damage the settings once.
vi.mock("./settings", async (importOriginal) => {
  const real = await importOriginal<typeof import("./settings")>();
  return { ...real, addHooks: vi.fn(real.addHooks), removeHooks: vi.fn(real.removeHooks) };
});

const WARNING = "Run this from the folder where you start Claude Code.";
const THEIRS = '{\n\t"hooks": {\n\t\t"Stop": [\n\t\t\t{\n\t\t\t\t"hooks": []\n\t\t\t}\n\t\t]\n\t},\n\t"model": "m"\n}\n';

let base: string;
let cwd: string;
let file: string;
let out: string;
let err: string;
let questions: string[];

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(join(tmpdir(), "pagecrew-cli-")));
  cwd = join(base, "app");
  file = join(cwd, ".claude", "settings.local.json");
  mkdirSync(cwd);
  out = err = "";
  questions = [];
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

function cli(args: string[], over: Partial<CliIo> & { answer?: boolean; during?: () => void } = {}) {
  const io: CliIo = {
    cwd,
    hookPath: join(base, "tool", "pagecrew", "dist", "hook.js"),
    isTTY: true,
    out: (text) => (out += `${text}\n`),
    err: (text) => (err += `${text}\n`),
    confirm: async (question) => {
      questions.push(question);
      over.during?.();
      return over.answer ?? false;
    },
    ...over,
  };
  // init and remove only ever run inside the temporary folder.
  expect(realpathSync.native(io.cwd).startsWith(base + sep)).toBe(true);
  return run(args, io);
}

function put(text: string | Buffer, path = file) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
const read = () => readFileSync(file, "utf8");
const install = (root: string) => {
  const hook = join(root, "node_modules", "pagecrew", "dist", "hook.js");
  put("", hook);
  return hook;
};
const commandIn = () => JSON.parse(read()).hooks.PreToolUse.at(-1).hooks[0].command as string;

/** Every file under the temporary folder, with its mode and contents. */
function snapshot(dir = base): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    const stat = lstatSync(path);
    const head = `${path} ${stat.mode.toString(8)}`;
    if (stat.isDirectory()) return [head, ...snapshot(path)];
    return [stat.isFile() ? `${head} ${readFileSync(path).toString("base64")}` : head];
  });
}

describe("help", () => {
  it.each([[[]], [["--help"]], [["init", "--help"]]])("%j", async (args) => {
    expect(await cli(args)).toBe(0);
    expect(out).toContain("init");
    expect(out).toContain("remove");
    expect(out).toContain("demo");
    expect(existsSync(file)).toBe(false);
  });

  it.each([[["nope"]], [["init", "--force"]], [["remove", "extra"]]])("rejects %j", async (args) => {
    expect(await cli(args)).toBe(1);
    expect(err).not.toBe("");
    expect(existsSync(join(cwd, ".claude"))).toBe(false);
  });
});

describe("init", () => {
  it("shows the new lines and writes nothing without a yes", async () => {
    put(THEIRS);
    const before = snapshot();
    expect(await cli(["init"])).toBe(1);
    expect(questions).toHaveLength(1);
    expect(out).toMatch(/^\+ .*pagecrew\/dist\/hook\.js/m);
    expect(snapshot()).toEqual(before);
  });

  it("writes after a yes, and then has nothing to change", async () => {
    put(THEIRS);
    expect(await cli(["init"], { answer: true })).toBe(0);
    expect(JSON.parse(read()).model).toBe("m");
    expect(read()).toContain('\n\t"model": "m"\n}\n');
    expect(out).toContain("vite.config");
    expect(out).toContain("pagecrew remove");
    const written = read();
    const { ino } = statSync(file);
    questions = [];
    out = "";
    expect(await cli(["init"])).toBe(0);
    expect(questions).toEqual([]);
    expect(out).toContain("Nothing to change");
    expect(read()).toBe(written);
    expect(statSync(file).ino).toBe(ino);
  });

  it("creates the file with --yes, without asking", async () => {
    expect(await cli(["init", "--yes"], { isTTY: false })).toBe(0);
    expect(out).toContain("This file is personal: keep it out of git.");
    expect(questions).toEqual([]);
    expect(commandIn()).toContain("/tool/pagecrew/dist/hook.js");
    expect(readdirSync(dirname(file))).toEqual(["settings.local.json"]);
  });

  it("writes nothing without a terminal or --yes", async () => {
    const before = snapshot();
    expect(await cli(["init"], { isTTY: false, answer: true })).toBe(1);
    expect(questions).toEqual([]);
    expect(err).toContain("--yes");
    expect(snapshot()).toEqual(before);
  });

  it("takes only y or yes as an answer", () => {
    expect(["y", "yes", " Y ", "YES"].every(isYes)).toBe(true);
    expect(["", "n", "yess", "ye", "si", "yes please"].some(isYes)).toBe(false);
  });

  it("prefers the installed package, found upwards and through links", async () => {
    const store = join(base, "store", "pagecrew@0.1.0", "node_modules", "pagecrew");
    put("", join(store, "dist", "hook.js"));
    mkdirSync(join(cwd, "node_modules"));
    symlinkSync(store, join(cwd, "node_modules", "pagecrew"));
    const inner = join(cwd, "packages", "web");
    mkdirSync(inner, { recursive: true });
    file = join(inner, ".claude", "settings.local.json");
    expect(await cli(["init", "--yes"], { cwd: inner })).toBe(0);
    expect(commandIn()).toBe(commandFor(join(cwd, "node_modules", "pagecrew", "dist", "hook.js")));
  });

  it("refuses a hook inside the npx cache, but remove still works there", async () => {
    const hookPath = join(base, "_npx", "abc", "node_modules", "pagecrew", "dist", "hook.js");
    const before = snapshot();
    expect(await cli(["init", "--yes"], { hookPath })).toBe(1);
    expect(err).toContain("npm i -D pagecrew");
    expect(snapshot()).toEqual(before);
    put(JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: commandFor(hookPath) }] }] } }));
    expect(await cli(["remove"], { hookPath })).toBe(0);
    expect(read()).toBe("{}");
  });

  it.each([
    ["a pnpm dlx cache", ["Caches", "pnpm", "dlx", "abc", "node_modules", "pagecrew"]],
    ["a bunx cache", ["T", "bunx-501-pagecrew@latest", "node_modules", "pagecrew"]],
    ["a pnpm store", ["global", ".pnpm", "pagecrew@0.1.0", "node_modules", "pagecrew"]],
  ])("refuses a hook inside %s, but remove still works there", async (_, parts) => {
    const hookPath = join(base, ...parts, "dist", "hook.js");
    put(THEIRS);
    const before = snapshot();
    expect(await cli(["init", "--yes"], { hookPath })).toBe(1);
    expect(err).toContain("npm i -D pagecrew");
    expect(snapshot()).toEqual(before);
    put(JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: commandFor(hookPath) }] }] } }));
    expect(await cli(["remove"], { hookPath })).toBe(0);
    expect(read()).toBe("{}");
  });

  it.each(["dlx", "my-dlx-app", "bunx-tools", "x.pnpm"])("works from a folder named %s", async (name) => {
    const hookPath = join(base, name, "pagecrew", "dist", "hook.js");
    expect(await cli(["init", "--yes"], { hookPath })).toBe(0);
    expect(commandIn()).toBe(commandFor(hookPath));
  });

  it("says that it does not support Windows yet", async () => {
    const before = snapshot();
    expect(await cli(["init", "--yes"], { platform: "win32" })).toBe(1);
    expect(err).toContain("does not support Windows yet");
    expect(snapshot()).toEqual(before);
  });

  it("warns about the folder before it asks", async () => {
    mkdirSync(join(base, ".git"));
    let shown = "";
    await cli(["init"], { during: () => (shown = out) });
    expect(shown).toContain(WARNING);
  });

  it("writes a command that sh can run, whatever the path", async () => {
    cwd = join(base, "my app é $HOME `x` \"q\"");
    file = join(cwd, ".claude", "settings.local.json");
    const hook = install(cwd);
    writeFileSync(hook, 'process.stdout.write("ran")');
    expect(await cli(["init", "--yes"])).toBe(0);
    expect(spawnSync("sh", ["-c", commandIn()], { encoding: "utf8" }).stdout).toBe("ran");
    expect(await cli(["remove"])).toBe(0);
    expect(read()).toBe("{}\n");
  });

  it("says it leaves alone a command that only mentions ours", async () => {
    put(JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: 'x "/a/pagecrew/dist/hook.js"' }] }] } }));
    expect(await cli(["init", "--yes"])).toBe(0);
    expect(out).toContain("Left alone");
    expect(out).toContain('x "/a/pagecrew/dist/hook.js"');
  });

  it.each([
    ["a git folder", () => mkdirSync(join(base, ".git"))],
    ["a git file", () => put("gitdir: x", join(base, ".git"))],
    ["pnpm workspaces", () => put("", join(base, "pnpm-workspace.yaml"))],
    ["npm workspaces", () => put('{"workspaces":["app"]}', join(base, "package.json"))],
  ])("warns under %s", async (_, make) => {
    make();
    expect(await cli(["init"])).toBe(1);
    expect(out).toContain(WARNING);
  });

  it("does not warn in a repository of its own, nor without a root above", async () => {
    put('{"name":"x"}', join(base, "package.json"));
    await cli(["init"]);
    mkdirSync(join(base, ".git"));
    mkdirSync(join(cwd, ".git"));
    await cli(["init"]);
    expect(out).not.toContain(WARNING);
  });
});

describe("remove", () => {
  it("says there is nothing to remove", async () => {
    expect(await cli(["remove"])).toBe(0);
    expect(existsSync(join(cwd, ".claude"))).toBe(false);
    put(THEIRS);
    expect(await cli(["remove"])).toBe(0);
    expect(out).toBe("Nothing to remove.\nNothing to remove.\n");
    expect(read()).toBe(THEIRS);
  });

  it("says which of the user's fields went with an entry", async () => {
    await cli(["init", "--yes"]);
    const settings = JSON.parse(read());
    settings.hooks.Stop[0].hooks[0].statusMessage = "mine";
    put(JSON.stringify(settings));
    out = "";
    expect(await cli(["remove"])).toBe(0);
    expect(out).toMatch(/Stop: .*statusMessage/);
    expect(out).not.toMatch(/PreToolUse: .*statusMessage/);
  });

  it("removes without asking and prints what it removed", async () => {
    put(THEIRS);
    await cli(["init", "--yes"]);
    out = "";
    expect(await cli(["remove"])).toBe(0);
    expect(questions).toEqual([]);
    expect(out).toContain("PreToolUse");
    expect(out).toContain("pagecrew/dist/hook.js");
    expect(read()).toBe(THEIRS);
  });
});

describe("refusals", () => {
  const ours = () => `"Stop":[{"hooks":[{"type":"command","command":"node \\"/a/pagecrew/dist/hook.js\\""}]}]`;
  const cases: [string, () => void][] = [
    ["invalid JSON", () => put("{ nope")],
    ["an empty file", () => put("")],
    ["bytes that are not UTF-8", () => put(Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d]))],
    ["two equal keys", () => put(`{"hooks":{${ours()},${ours()}}}`)],
    ["an unexpected shape", () => put('{"hooks":{"Stop":{}}}')],
    ["a read-only file", () => (put(`{"hooks":{${ours().replace("/a/", "/b/")}}}`), chmodSync(file, 0o444))],
    ["a .claude that is a file", () => put("x", join(cwd, ".claude"))],
    ["a settings file that is a folder", () => mkdirSync(file, { recursive: true })],
    ["a broken link", () => (mkdirSync(dirname(file)), symlinkSync(join(base, "gone"), file))],
  ];
  it.each(cases)("leaves everything as it was: %s", async (name, make) => {
    make();
    const before = snapshot();
    expect(await cli(["init", "--yes"])).toBe(1);
    expect(err).toContain("Nothing was written");
    expect(err).toContain(file);
    expect(snapshot()).toEqual(before);
    // Without a .claude folder there is nothing to remove.
    if (name !== "a .claude that is a file") expect(await cli(["remove"])).toBe(1);
    expect(snapshot()).toEqual(before);
  });

  it.each([
    ["init", addHooks, ["init", "--yes"]],
    ["remove", removeHooks, ["remove"]],
  ])("writes nothing if %s would touch what is not ours", async (_, change, args) => {
    put(`{"model":"m","hooks":{${ours()}}}`);
    vi.mocked(change).mockImplementationOnce(() => ({}));
    const before = snapshot();
    expect(await cli(args)).toBe(1);
    expect(err).toContain("not pagecrew's");
    expect(snapshot()).toEqual(before);
  });

  it.each([0o644, 0o400])("writes nothing if the mode becomes %s while the question is on screen", async (mode) => {
    put(THEIRS);
    chmodSync(file, 0o600);
    let changed: string[] = [];
    const during = () => {
      chmodSync(file, mode);
      changed = snapshot();
    };
    expect(await cli(["init"], { answer: true, during })).toBe(1);
    expect(err).toContain("again");
    expect(snapshot()).toEqual(changed);
  });

  it("leaves a read-only folder as it was", async () => {
    put(THEIRS);
    chmodSync(dirname(file), 0o555);
    const before = snapshot();
    expect(await cli(["init", "--yes"])).toBe(1);
    expect(snapshot()).toEqual(before);
    chmodSync(dirname(file), 0o755);
  });

  it.each([
    ["changes", THEIRS],
    ["appears", null],
  ])("writes nothing if the file %s while the question is on screen", async (_, initial) => {
    if (initial) put(initial);
    let changed: string[] = [];
    const during = () => {
      put('{"permissions":{"allow":["x"]}}');
      changed = snapshot();
    };
    expect(await cli(["init"], { answer: true, during })).toBe(1);
    expect(err).toContain("again");
    expect(snapshot()).toEqual(changed);
  });
});

describe("the file", () => {
  it("is written through a link, keeping its permissions", async () => {
    const real = join(base, "dotfiles", "claude.json");
    put(THEIRS, real);
    chmodSync(real, 0o600);
    mkdirSync(dirname(file));
    symlinkSync(real, file);
    expect(await cli(["init", "--yes"])).toBe(0);
    expect(lstatSync(file).isSymbolicLink()).toBe(true);
    expect(statSync(real).mode & 0o777).toBe(0o600);
    expect(readFileSync(real, "utf8")).toContain("pagecrew");
    expect(readdirSync(dirname(real))).toEqual(["claude.json"]);
    expect(await cli(["remove"])).toBe(0);
    expect(readFileSync(real, "utf8")).toBe(THEIRS);
  });
});
