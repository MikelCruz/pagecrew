// Usage: node e2e/matrix.mjs <combo>
// Copies the example app and the test cases into .matrix/<combo>/, pins versions,
// installs and adds the packed pagecrew build. Run `npm run build` first.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { COMBOS, READY_FILE, expectedCopies } from "./combo.ts";

const name = process.argv[2];
const combo = Object.hasOwn(COMBOS, name) ? COMBOS[name] : undefined;
if (!combo) {
  console.error(`Unknown combo "${name}". Use one of: ${Object.keys(COMBOS).join(", ")}`);
  process.exit(1);
}

const repo = join(import.meta.dirname, "..");
const target = join(repo, ".matrix", name);
const [pluginName, pluginVersion] = combo.plugin;

if (!existsSync(join(repo, "dist", "index.js"))) {
  console.error("dist/ is missing. Run `npm run build` first.");
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
const copies = expectedCopies(name);
const pkg = JSON.parse(copies.get("package.json").toString());
pkg.dependencies = { react: combo.react, "react-dom": combo.react };
pkg.devDependencies = { vite: combo.vite, [pluginName]: pluginVersion };
copies.set("package.json", JSON.stringify(pkg, null, 2) + "\n");

for (const [path, content] of copies) {
  const file = join(target, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

const npm = (args, cwd) => execFileSync("npm", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const packed = JSON.parse(npm(["pack", "--json", "--pack-destination", target], repo));
const tarball = (Array.isArray(packed) ? packed[0] : Object.values(packed)[0]).filename;

npm(["install", "--no-audit", "--no-fund"], target);
npm(["install", "--no-audit", "--no-fund", "--save-dev", `./${tarball}`], target);

writeFileSync(join(target, READY_FILE), JSON.stringify(combo));
console.log(`Ready: .matrix/${name}`);
