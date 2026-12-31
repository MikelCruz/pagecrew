import { existsSync, readFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { demo } from "./demo";
import { diffLines } from "./diff";
import { assertWritable, readSettingsFile, writeSettingsFile } from "./file";
import {
  addHooks,
  assertOthersUntouched,
  formatSettings,
  mentions,
  ourHooks,
  parseSettings,
  removeHooks,
} from "./settings";

export interface CliIo {
  cwd: string;
  /** hook.js next to the running CLI. */
  hookPath: string;
  isTTY: boolean;
  out(text: string): void;
  err(text: string): void;
  confirm(question: string): Promise<boolean>;
  /** `process.platform` unless a test says otherwise. */
  platform?: string;
}

export const isYes = (answer: string): boolean => /^y(es)?$/i.test(answer.trim());

const HELP = `Usage: pagecrew <command>

  init [--yes]  Add pagecrew's hooks to .claude/settings.local.json in this folder
  remove        Take them out again
  demo          Show simulated agents on the open page (dev server running)

  --yes         Write without asking
  --help        Show this help`;

const VITE_HINT = `Add the plugin to your vite.config:

  import pagecrew from "pagecrew";
  export default defineConfig({ plugins: [react(), pagecrew()] });

Before you uninstall pagecrew, run \`npx pagecrew remove\`.`;

/** The folder and those above it. */
function* upwards(from: string): Generator<string> {
  for (let dir = from; ; dir = dirname(dir)) {
    yield dir;
    if (dirname(dir) === dir) return;
  }
}

/**
 * The installed package, without resolving links: with pnpm the real path contains the
 * version and breaks on the next update. Null if the only copy is at a path that will
 * stop working.
 */
function findHook({ cwd, hookPath }: CliIo): string | null {
  for (const dir of upwards(cwd)) {
    const hook = join(dir, "node_modules", "pagecrew", "dist", "hook.js");
    if (existsSync(hook)) return hook;
  }
  return isPassing(hookPath) ? null : hookPath;
}

/** In the cache of npx, pnpm dlx or bunx, or in pnpm's store, whose path has the version. */
function isPassing(path: string): boolean {
  return path
    .split(sep)
    .some(
      (name, at, all) =>
        name === "_npx" || name === ".pnpm" || (name === "dlx" && all[at - 1] === "pnpm") || /^bunx-\d+-/.test(name),
    );
}

function hasWorkspaces(dir: string): boolean {
  try {
    return Boolean(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).workspaces);
  } catch {
    return false;
  }
}

function hasRootAbove(cwd: string): boolean {
  if (existsSync(join(cwd, ".git"))) return false;
  for (const dir of upwards(dirname(cwd))) {
    if (existsSync(join(dir, ".git")) || existsSync(join(dir, "pnpm-workspace.yaml")) || hasWorkspaces(dir)) return true;
  }
  return false;
}

const settingsPath = (cwd: string) => join(cwd, ".claude", "settings.local.json");

function load(cwd: string) {
  const file = readSettingsFile(settingsPath(cwd));
  return { file, settings: file.text === null ? {} : parseSettings(file.text) };
}

function reportMentions(settings: object, io: CliIo): void {
  const found = mentions(settings);
  if (found.length === 0) return;
  io.out(`Left alone, as pagecrew did not write them:\n${found.map((command) => `  ${command}`).join("\n")}`);
}

async function init(yes: boolean, io: CliIo): Promise<number> {
  if ((io.platform ?? process.platform) === "win32") {
    io.err("pagecrew init does not support Windows yet. Nothing was written.");
    return 1;
  }
  const hookPath = findHook(io);
  if (hookPath === null) {
    io.err(
      "pagecrew is running from a package cache or store, at a path that can disappear and leave a broken hook.\n" +
        "Install it first with `npm i -D pagecrew`, then run `npx pagecrew init` again. Nothing was written.",
    );
    return 1;
  }
  const { file, settings } = load(io.cwd);
  const next = addHooks(settings, hookPath);
  assertOthersUntouched(settings, next);
  reportMentions(next, io);
  if (file.text !== null && JSON.stringify(next) === JSON.stringify(settings)) {
    io.out(`Nothing to change: the hooks are already in ${file.path}.\n\n${VITE_HINT}`);
    return 0;
  }
  assertWritable(file);
  const text = formatSettings(next, file.text);
  if (hasRootAbove(io.cwd)) io.out("Run this from the folder where you start Claude Code.");
  io.out(`Changes to ${file.path}:\n\n${diffLines(file.text ?? "", text)}\n`);
  if (!yes) {
    if (!io.isTTY) {
      io.err("This is not an interactive terminal: run again with --yes to write. Nothing was written.");
      return 1;
    }
    if (!(await io.confirm("Write these changes? [y/N] "))) {
      io.out("Nothing was written.");
      return 1;
    }
  }
  writeSettingsFile(file, text);
  io.out(`Wrote ${file.path}.\nThis file is personal: keep it out of git.\n\n${VITE_HINT}`);
  return 0;
}

function remove(io: CliIo): number {
  const { file, settings } = load(io.cwd);
  const next = removeHooks(settings);
  const gone = ourHooks(settings);
  if (gone.length === 0) {
    reportMentions(next, io);
    io.out("Nothing to remove.");
    return 0;
  }
  assertOthersUntouched(settings, next);
  assertWritable(file);
  writeSettingsFile(file, formatSettings(next, file.text));
  const lines = gone.map(({ event, command, added }) => {
    const note = added.length > 0 ? ` (with the fields you added: ${added.join(", ")})` : "";
    return `  ${event}: ${command}${note}`;
  });
  io.out(`Removed from ${file.path}:\n${lines.join("\n")}`);
  reportMentions(next, io);
  return 0;
}

/** Runs a command and returns the exit code. */
export async function run(argv: string[], io: CliIo): Promise<number> {
  const [command, ...options] = argv;
  if (command === undefined || argv.includes("--help") || argv.includes("-h")) {
    io.out(HELP);
    return 0;
  }
  if (command === "demo" && options.length === 0) return demo(io);
  try {
    if (command === "init" && options.every((option) => option === "--yes")) return await init(options.length > 0, io);
    if (command === "remove" && options.length === 0) return remove(io);
  } catch (error) {
    io.err(`pagecrew: cannot change ${settingsPath(io.cwd)}.\n${(error as Error).message}\nNothing was written.`);
    return 1;
  }
  io.err(`pagecrew: unknown command \`${argv.join(" ")}\`.\n\n${HELP}`);
  return 1;
}
