// What a combo in .matrix/<name>/ is made of, shared by matrix.mjs (which writes it)
// and the specs (which refuse to run against an incomplete or outdated copy).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export const COMBOS: Record<string, { vite: string; react: string; plugin: [name: string, version: string] }> = {
  v5r18: { vite: "5", react: "18", plugin: ["@vitejs/plugin-react", "4"] },
  v6r18: { vite: "6", react: "18", plugin: ["@vitejs/plugin-react", "4"] },
  v7r19: { vite: "7", react: "19", plugin: ["@vitejs/plugin-react", "5"] },
  v8r19: { vite: "8", react: "19", plugin: ["@vitejs/plugin-react", "6"] },
  v8r19swc: { vite: "8", react: "19", plugin: ["@vitejs/plugin-react-swc", "4"] },
};

/** Written last by matrix.mjs, so its presence means every step succeeded. */
export const READY_FILE = "matrix-ready.json";

const repo = join(import.meta.dirname, "..");
const REACT_IMPORT = '"@vitejs/plugin-react"';
const SKIP = new Set(["node_modules", "dist", "package-lock.json"]);

/** Files under `dir`, relative to it and with "/". Dotfiles are left out. */
function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (name.startsWith(".") || SKIP.has(name)) return [];
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path).map((file) => `${name}/${file}`) : [name];
  });
}

/** Content of every file copied into the combo, by its path there. */
export function expectedCopies(combo: string): Map<string, Buffer> {
  const copies = new Map<string, Buffer>();
  const add = (from: string, to: string) => {
    for (const file of listFiles(from)) copies.set(to + file, readFileSync(join(from, file)));
  };
  add(join(repo, "examples", "studio"), "");
  add(join(repo, "e2e", "cases", "app"), "cases/");
  add(join(repo, "e2e", "cases", "adversarial"), "adversarial/");
  copies.set("serve.mjs", readFileSync(join(repo, "e2e", "serve.mjs")));

  const config = String(copies.get("vite.config.js"));
  if (!config.includes(REACT_IMPORT)) {
    throw new Error(`examples/studio/vite.config.js does not import ${REACT_IMPORT}, so the React plugin cannot be swapped.`);
  }
  copies.set("vite.config.js", Buffer.from(config.replace(REACT_IMPORT, `"${COMBOS[combo].plugin[0]}"`)));
  return copies;
}

/** Returns the folder of a combo, or throws if it is not exactly what the repo would build now. */
export function requireCombo(combo: string): string {
  const target = join(repo, ".matrix", combo);
  const ready = join(target, READY_FILE);
  const fail = (reason: string) => {
    throw new Error(`.matrix/${combo} ${reason}. Run: npm run build && node e2e/matrix.mjs ${combo}`);
  };

  if (!COMBOS[combo]) throw new Error(`Unknown combo "${combo}". Use one of: ${Object.keys(COMBOS).join(", ")}`);
  if (!existsSync(ready)) fail("is missing or was not fully installed");
  if (readFileSync(ready, "utf8") !== JSON.stringify(COMBOS[combo])) fail("was installed with other versions");

  const stale: string[] = [];
  const compare = (path: string, content: Buffer) => {
    const file = join(target, path);
    if (!existsSync(file) || !readFileSync(file).equals(content)) stale.push(path);
  };

  const copies = expectedCopies(combo);
  copies.delete("package.json"); // Rewritten by the install; the ready file covers its versions.
  for (const [path, content] of copies) compare(path, content);
  for (const dir of ["src", "public", "cases", "adversarial"]) {
    for (const file of listFiles(join(target, dir))) {
      if (!copies.has(`${dir}/${file}`)) stale.push(`${dir}/${file}`);
    }
  }

  const built = listFiles(join(repo, "dist"));
  if (built.length === 0) fail("cannot be checked because dist/ is missing");
  for (const file of built) compare(`node_modules/pagecrew/dist/${file}`, readFileSync(join(repo, "dist", file)));
  for (const file of listFiles(join(target, "node_modules", "pagecrew", "dist"))) {
    if (!built.includes(file)) stale.push(`node_modules/pagecrew/dist/${file}`);
  }

  if (stale.length > 0) fail(`is out of date (${stale.join(", ")})`);
  return target;
}
