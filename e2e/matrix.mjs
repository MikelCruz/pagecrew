// Usage: node e2e/matrix.mjs <combo>
// Copies the example app into .matrix/<combo>/, pins versions, installs and adds
// the packed pagecrew build. Run `npm run build` first.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const COMBOS = {
  v5r18: { vite: "5", react: "18", plugin: ["@vitejs/plugin-react", "4"] },
  v6r18: { vite: "6", react: "18", plugin: ["@vitejs/plugin-react", "4"] },
  v7r19: { vite: "7", react: "19", plugin: ["@vitejs/plugin-react", "5"] },
  v8r19: { vite: "8", react: "19", plugin: ["@vitejs/plugin-react", "6"] },
  v8r19swc: { vite: "8", react: "19", plugin: ["@vitejs/plugin-react-swc", "4"] },
};

const name = process.argv[2];
const combo = Object.hasOwn(COMBOS, name) ? COMBOS[name] : undefined;
if (!combo) {
  console.error(`Unknown combo "${name}". Use one of: ${Object.keys(COMBOS).join(", ")}`);
  process.exit(1);
}

const repo = join(import.meta.dirname, "..");
const source = join(repo, "examples", "studio");
const target = join(repo, ".matrix", name);
const [pluginName, pluginVersion] = combo.plugin;

if (!existsSync(join(repo, "dist", "index.js"))) {
  console.error("dist/ is missing. Run `npm run build` first.");
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(source, target, {
  recursive: true,
  filter: (path) => !["node_modules", "dist", "package-lock.json"].includes(basename(path)),
});
cpSync(join(repo, "e2e", "serve.mjs"), join(target, "serve.mjs"));

const pkg = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
pkg.dependencies = { react: combo.react, "react-dom": combo.react };
pkg.devDependencies = { vite: combo.vite, [pluginName]: pluginVersion };
writeFileSync(join(target, "package.json"), JSON.stringify(pkg, null, 2) + "\n");

const configPath = join(target, "vite.config.js");
const config = readFileSync(configPath, "utf8").replace('"@vitejs/plugin-react"', `"${pluginName}"`);
writeFileSync(configPath, config);

const npm = (args, cwd) => execFileSync("npm", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const packed = JSON.parse(npm(["pack", "--json", "--pack-destination", target], repo));
const tarball = (Array.isArray(packed) ? packed[0] : Object.values(packed)[0]).filename;

npm(["install", "--no-audit", "--no-fund"], target);
npm(["install", "--no-audit", "--no-fund", "--save-dev", `./${tarball}`], target);

console.log(`Ready: .matrix/${name}`);
