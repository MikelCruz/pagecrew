import { randomBytes } from "node:crypto";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { realish } from "./filter";

// Shared with the hook, which starts on every tool call: only `node:` imports,
// no work on load and no output.

export interface ServerEntry {
  v: 1;
  root: string;
  port: number;
  pid: number;
  token: string;
}

const MAX_PID = 2 ** 31 - 1;

export function registryDir(env: NodeJS.ProcessEnv, home: string): string {
  if (env.PAGECREW_HOME) return env.PAGECREW_HOME;
  // The XDG specification says to ignore relative paths.
  const xdg = env.XDG_CACHE_HOME;
  return join(xdg && isAbsolute(xdg) ? xdg : join(home, ".cache"), "pagecrew");
}

function isMine(uid: number): boolean {
  return process.getuid === undefined || process.getuid() === uid;
}

function prepareDir(dir: string, chosen: boolean): void {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // mkdir leaves an existing folder as it was.
  const stats = statSync(dir);
  if (!isMine(stats.uid)) throw new Error(`${dir} belongs to another user`);

  // Only pagecrew's own folder is closed. One that the user chose, or linked to, may
  // have other uses: it stays as it is, and will do if nobody else can write in it.
  // Entries are private files in any case.
  if (!chosen && !lstatSync(dir).isSymbolicLink()) {
    if ((stats.mode & 0o777) !== 0o700) chmodSync(dir, 0o700);
  } else if (process.getuid !== undefined && (stats.mode & 0o022) !== 0) {
    throw new Error(`${dir} is not safe for pagecrew: other users can write in it`);
  }
}

/**
 * Announces a server to the hook and returns the function that withdraws it.
 * Throws if there is no safe folder to write in: callers must catch it and let Vite
 * carry on without pagecrew.
 */
export function register(e: ServerEntry): () => void {
  const dir = registryDir(process.env, homedir());
  prepareDir(dir, Boolean(process.env.PAGECREW_HOME));
  // Servers that were killed could not withdraw their own entries.
  listServers();

  // One process can hold several servers, so the PID alone is not enough.
  const id = `${e.pid}-${randomBytes(8).toString("hex")}`;
  const path = join(dir, `${id}.json`);
  const draft = join(dir, `${id}.tmp`);
  const { v, port, pid, token } = e;
  try {
    // Renamed once complete, so nobody reads half an entry.
    writeFileSync(draft, JSON.stringify({ v, root: realish(e.root), port, pid, token }), { flag: "wx", mode: 0o600 });
    renameSync(draft, path);
  } catch (error) {
    rmSync(draft, { force: true });
    throw error;
  }
  return () => remove(path);
}

function remove(path: string): void {
  try {
    unlinkSync(path);
  } catch {
    // Already gone, or not removable: the next listServers tries again.
  }
}

function parseEntry(value: unknown): ServerEntry | null {
  if (typeof value !== "object" || value === null) return null;
  const { v, root, port, pid, token } = value as Record<string, unknown>;
  if (v !== 1) return null;
  if (typeof root !== "string" || !isAbsolute(root)) return null;
  if (typeof token !== "string" || token === "") return null;
  if (!isIntegerUpTo(port, 65_535) || !isIntegerUpTo(pid, MAX_PID)) return null;
  return { v, root, port, pid, token };
}

function isIntegerUpTo(value: unknown, max: number): value is number {
  return Number.isInteger(value) && (value as number) > 0 && (value as number) <= max;
}

function readEntry(path: string): ServerEntry | null {
  try {
    const stats = lstatSync(path);
    if (!stats.isFile() || !isMine(stats.uid)) return null;
    return parseEntry(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return null;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Any other failure, such as EPERM, does not prove that the process is gone.
    return (error as NodeJS.ErrnoException).code !== "ESRCH";
  }
}

/** The servers of live processes. Deletes the entries of dead ones; never throws. */
export function listServers(): ServerEntry[] {
  let dir: string;
  let files: string[];
  try {
    dir = registryDir(process.env, homedir());
    files = readdirSync(dir);
  } catch {
    return [];
  }

  const servers: ServerEntry[] = [];
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const path = join(dir, file);
    // Broken or unknown files may belong to another version: leave them alone.
    const entry = readEntry(path);
    if (!entry) continue;
    if (isAlive(entry.pid)) servers.push(entry);
    else remove(path);
  }
  return servers;
}
