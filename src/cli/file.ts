import { randomBytes } from "node:crypto";
import {
  accessSync,
  chmodSync,
  constants,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { SettingsError } from "./settings";

export interface SettingsFile {
  path: string;
  /** Where the content lives, if `path` is a link. */
  real: string;
  /** Null if there is no file. */
  text: string | null;
  mode?: number;
}

export function readSettingsFile(path: string): SettingsFile {
  try {
    lstatSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return { path, real: path, text: null };
  }
  const real = realpathSync(path);
  const stat = statSync(real);
  if (!stat.isFile()) throw new SettingsError(`${path} is not a file.`);
  const bytes = readFileSync(real);
  const text = bytes.toString("utf8");
  if (!Buffer.from(text).equals(bytes)) throw new SettingsError(`${path} is not UTF-8.`);
  return { path, real, text, mode: stat.mode & 0o7777 };
}

export function assertWritable({ path, real, mode }: SettingsFile): void {
  if (mode === undefined) return;
  // The mode too: root can write to anything.
  if ((mode & 0o222) === 0) throw new SettingsError(`${path} is read-only.`);
  accessSync(real, constants.W_OK);
}

/**
 * Replaces the file in one step, unless it is no longer what was read: Claude Code
 * writes to it too, when the user approves a permission.
 */
export function writeSettingsFile(before: SettingsFile, data: string): void {
  const { path, real, mode } = before;
  const dir = dirname(real);
  const madeDir = before.text === null && mkdirSync(dir, { recursive: true }) !== undefined;
  const temp = join(dir, `.${basename(real)}.${randomBytes(6).toString("hex")}.tmp`);
  let done = false;
  try {
    writeFileSync(temp, data, { flag: "wx", mode: mode ?? 0o666 });
    // The umask applies on creation.
    if (mode !== undefined) chmodSync(temp, mode);
    const now = readSettingsFile(path);
    if (now.real !== real || now.text !== before.text || now.mode !== mode) {
      throw new SettingsError(`${path} changed in the meantime. Run the command again.`);
    }
    renameSync(temp, real);
    done = true;
  } finally {
    if (!done) {
      rmSync(temp, { force: true });
      if (madeDir) {
        try {
          rmdirSync(dir);
        } catch {
          // Someone else wrote in it meanwhile: it stays, and the first error is the one to report.
        }
      }
    }
  }
}
