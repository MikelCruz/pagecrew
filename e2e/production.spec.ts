// Nothing of pagecrew may reach production, and it may only switch on for a dev server.
// Each case runs in its own process, as a user's would: the test runner's environment
// must not decide what Vite and React build.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { requireCombo } from "./combo";
import { combo } from "./harness";

// Evaluated from the folder of the combo, so "vite" and "pagecrew" resolve from there.
const SCRIPT = `
import { existsSync, readdirSync } from "node:fs";
import pagecrew from "pagecrew";
import { build, createServer, preview, resolveConfig } from "vite";

const { task, outDir, mode, plugin } = JSON.parse(process.env.TASK);
const home = process.env.PAGECREW_HOME;
const config = {
  root: process.cwd(),
  cacheDir: "node_modules/.vite-production",
  plugins: plugin ? [pagecrew()] : [],
  logLevel: "error",
  build: { outDir, emptyOutDir: true },
  server: { host: "127.0.0.1" },
  preview: { host: "127.0.0.1" },
};
const entries = () => (existsSync(home) ? readdirSync(home) : []);
const names = async (command) =>
  (await resolveConfig({ ...config, mode }, command)).plugins.map(({ name }) => name).filter((name) => name.startsWith("pagecrew"));

let result;
if (task === "build") {
  await build({ ...config, mode });
  const listed = config.plugins.flat(Infinity).map(({ name }) => name).filter((name) => name.startsWith("pagecrew"));
  result = { listed, plugins: await names("build") };
} else {
  const server = task === "preview" ? await preview(config) : await (await createServer(config)).listen();
  const response = await fetch(server.resolvedUrls.local[0]);
  result = { status: response.status, html: await response.text(), entries: entries() };
  await server.close();
}
process.stdout.write("\\n" + JSON.stringify(result));
`;

interface Task {
  task: "build" | "serve" | "preview";
  outDir: string;
  plugin: boolean;
  mode?: "production" | "development";
}

let root: string;
let temp: string;

test.beforeAll(() => {
  root = requireCombo(combo);
});
test.beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), "pagecrew-production-"));
});
test.afterEach(() => {
  rmSync(temp, { recursive: true, force: true });
});

function run(task: Task, env: Record<string, string> = {}) {
  const clean: NodeJS.ProcessEnv = { ...process.env };
  delete clean.NODE_ENV;
  delete clean.VITEST;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", SCRIPT], {
    cwd: root,
    env: { ...clean, ...env, PAGECREW_HOME: join(temp, "home"), TASK: JSON.stringify(task) },
    encoding: "utf8",
    timeout: 90_000,
  });
  return JSON.parse(out.slice(out.lastIndexOf("\n") + 1));
}

/** Hash of every file under `dir`, by its path there. */
function files(dir: string): Record<string, string> {
  const all = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((name) => statSync(join(dir, name)).isFile());
  return Object.fromEntries(
    all.sort().map((name) => [name, createHash("sha256").update(readFileSync(join(dir, name))).digest("hex")]),
  );
}

for (const mode of ["production", "development"] as const) {
  test(`vite build --mode ${mode} gives the same files with and without pagecrew`, () => {
    const without = join(temp, "without");
    const withIt = join(temp, "with");
    // NODE_ENV, and not the mode, is what gets development code into a build.
    const env: Record<string, string> = mode === "development" ? { NODE_ENV: "development" } : {};
    run({ task: "build", outDir: without, plugin: false, mode }, env);
    const { listed, plugins } = run({ task: "build", outDir: withIt, plugin: true, mode }, env);
    expect(listed, "pagecrew must be in the configuration that Vite filters").toContain("pagecrew");

    expect(Object.keys(files(without))).toContain("index.html");
    expect(Object.keys(files(without)).some((name) => name.endsWith(".js"))).toBe(true);
    expect(files(withIt)).toEqual(files(without));
    expect(plugins).toEqual([]);
    for (const name of Object.keys(files(withIt))) {
      // A development build holds the path of each file, and that of this repo has the name in it.
      const text = readFileSync(join(withIt, name), "latin1").replaceAll(root, "<app>");
      expect(text, name).not.toMatch(/pagecrew/i);
    }
  });
}

// The control of the two cases below, and of the builds above: this configuration does turn it on.
test("the same configuration turns pagecrew on for the dev server", () => {
  const { status, html, entries } = run({ task: "serve", outDir: join(temp, "out"), plugin: true });

  expect(status).toBe(200);
  expect(html).toContain("pagecrew:client");
  expect(entries).toHaveLength(1);
});

// This checks the outcome. The `isPreview` switch is tested in src/plugin/index.test.ts.
test("vite preview does not turn pagecrew on", () => {
  const outDir = join(temp, "out");
  run({ task: "build", outDir, plugin: true });
  const { status, html, entries } = run({ task: "preview", outDir, plugin: true });

  expect(status).toBe(200);
  expect(html).not.toMatch(/pagecrew/i);
  expect(entries).toEqual([]);
});

test("a server started under Vitest does not turn pagecrew on", () => {
  const { status, html, entries } = run({ task: "serve", outDir: join(temp, "out"), plugin: true }, { VITEST: "true" });

  expect(status).toBe(200);
  expect(html).not.toMatch(/pagecrew/i);
  expect(entries).toEqual([]);
});
