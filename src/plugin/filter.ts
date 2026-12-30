import { realpathSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, type posix, relative, resolve, sep } from "node:path";

// Shared with the hook, which starts on every tool call: only `node:` imports,
// no work on load and no output.

const APP_CODE = new Set([".js", ".jsx", ".ts", ".tsx", ".css", ".scss", ".sass", ".less"]);
const IGNORED_FOLDERS = new Set(["node_modules", "dist", "__tests__"]);
const TEST_OR_CONFIG = /\.(test|spec|config)\./;

/** Whether `path` is `root` or something below it. Compares text: resolve links first. */
export function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * The real path of a file that may not exist yet: resolves its closest existing
 * ancestor and keeps the rest as given. Uses the native call, like Vite, so that
 * both agree on case and accents.
 */
export function realish(file: string): string {
  let existing = resolve(file);
  let missing = "";
  for (;;) {
    try {
      return join(realpathSync.native(existing), missing);
    } catch {
      const parent = dirname(existing);
      if (parent === existing) return join(existing, missing);
      missing = join(basename(existing), missing);
      existing = parent;
    }
  }
}

/**
 * The path of a file as the page may know it: relative to the root, with "/". Null if there is
 * none, as between two Windows drives, where `relative` returns the absolute path.
 */
export function pagePath(
  root: string,
  file: string,
  paths: Pick<typeof posix, "relative" | "isAbsolute"> = { relative, isAbsolute },
): string | null {
  const path = paths.relative(root, file);
  return paths.isAbsolute(path) ? null : path.replaceAll("\\", "/");
}

/** Whether an agent touching `file` is worth showing in the app served from `root`. */
export function isRelevant(file: string, root: string, inGraph: (file: string) => boolean): boolean {
  const path = realish(file);
  if (inGraph(path)) return true;

  const realRoot = realish(root);
  if (!isInside(realRoot, path) || !APP_CODE.has(extname(path))) return false;

  // Only names below the root count: the project itself may live in a folder called "dist".
  const names = relative(realRoot, path).split(sep);
  if (names.some((name) => name.startsWith(".") || IGNORED_FOLDERS.has(name))) return false;
  return !TEST_OR_CONFIG.test(basename(path));
}
