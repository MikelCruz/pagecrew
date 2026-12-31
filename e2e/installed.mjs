// Usage: node e2e/installed.mjs <pagecrew tarball>
// Installs the packed package in a new folder outside the repo and uses it as a user would:
// --help, init, the hook that init wrote, and a Vite server that receives its event.
// Plain JavaScript with node: imports only, so it runs on the oldest supported Node
// without building or installing anything from the repo.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";

const tarball = resolve(process.argv[2] ?? "");
assert(process.argv[2] && existsSync(tarball), "Usage: node e2e/installed.mjs <pagecrew tarball>");

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "pagecrew-installed-")));
const app = join(temp, "app");
const home = join(temp, "home");

// Every child uses the Node that runs this script.
const env = { ...process.env, PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}` };
delete env.NODE_ENV;
const isolated = { ...env, PAGECREW_HOME: home };
const exec = (command, args, options = {}) =>
  execFileSync(command, args, { cwd: app, env: isolated, encoding: "utf8", timeout: 300_000, ...options });

// Loaded in a process of its own, from the app: "vite" and "pagecrew" resolve from there.
const SERVER = `
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pagecrew from "pagecrew";
import { createServer } from "vite";

const root = process.cwd();
const server = await createServer({ root, configFile: false, plugins: [pagecrew()], server: { host: "127.0.0.1" }, logLevel: "error" });
const sent = [];
const send = server.ws.send;
server.ws.send = (...args) => {
  sent.push(args);
  return send.apply(server.ws, args);
};
await server.listen();
const html = await (await fetch(server.resolvedUrls.local[0])).text();
const entries = readdirSync(process.env.PAGECREW_HOME).length;

const settings = JSON.parse(readFileSync(join(root, ".claude", "settings.local.json"), "utf8"));
const [{ command }] = settings.hooks.PreToolUse.flatMap(({ hooks }) => hooks);
const event = {
  hook_event_name: "PreToolUse",
  session_id: "installed",
  cwd: root,
  tool_name: "Edit",
  tool_input: { file_path: join(root, "main.js") },
  tool_use_id: "t1",
};
// Asynchronous: this process has to answer the hook.
const hook = await new Promise((resolve) => {
  const child = spawn(command, { shell: true, cwd: root });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  child.on("close", (code) => resolve({ code, output }));
  child.stdin.end(JSON.stringify(event));
});
await server.close();
console.log(JSON.stringify({ html, entries, hook, sent, command, left: readdirSync(process.env.PAGECREW_HOME).length }));
process.exit(0);
`;

try {
  mkdirSync(app, { recursive: true });
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "installed", private: true, type: "module" }));
  writeFileSync(join(app, "index.html"), '<!doctype html><body><script type="module" src="/main.js"></script></body>\n');
  writeFileSync(join(app, "main.js"), 'document.body.append("app");\n');
  exec("npm", ["install", "--no-audit", "--no-fund", "react@19", "react-dom@19", "vite@8"], { env });
  exec("npm", ["install", "--no-audit", "--no-fund", "--save-dev", tarball], { env });
  console.log(`Node ${process.version}, vite ${JSON.parse(readFileSync(join(app, "node_modules/vite/package.json"), "utf8")).version}`);

  assert.match(exec("npx", ["--no-install", "pagecrew", "--help"]), /Usage: pagecrew <command>/);
  console.log("ok --help");

  assert.match(exec("npx", ["--no-install", "pagecrew", "init", "--yes"]), /Wrote /);
  console.log("ok init --yes");

  writeFileSync(join(app, "server.mjs"), SERVER);
  const out = exec(process.execPath, ["server.mjs"]).trim();
  const { html, entries, hook, sent, command, left } = JSON.parse(out.slice(out.lastIndexOf("\n") + 1));
  assert(command.includes(join(app, "node_modules", "pagecrew", "dist", "hook.js")), command);
  assert.match(html, /pagecrew:client/);
  assert.equal(entries, 1);
  assert.deepEqual(hook, { code: 0, output: "" });
  console.log("ok hook: code 0, no output");
  const agents = sent.filter(([type]) => type === "pagecrew:state").flatMap(([, data]) => data.agents);
  assert(agents.some(({ file }) => file === "main.js"), `the event did not reach the server: ${JSON.stringify(sent)}`);
  assert.equal(left, 0);
  console.log("ok server received the event and left no entry");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
