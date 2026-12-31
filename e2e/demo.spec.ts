// The real command against a real server and page.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { requireCombo } from "./combo";
import { combo, type Server, warmUp } from "./harness";

const NO_SERVER = "No running Vite server with pagecrew found here. Start your dev server first.";
const NO_PAGE = "Open your app in the browser first.";
const CURSOR = '[data-pagecrew] [data-part="cursor"]';

let root: string;
let start: () => Promise<Server>;
let app: Server | undefined;

/** Runs the installed command in a folder, as `npx pagecrew demo` does. */
function demo(cwd = root): Promise<{ code: number; out: string; ms: number }> {
  const from = performance.now();
  return new Promise((resolve) => {
    execFile(process.execPath, [join(root, "node_modules/pagecrew/dist/cli.js"), "demo"], { cwd }, (error, stdout, stderr) => {
      const code = typeof error?.code === "number" ? error.code : error ? -1 : 0;
      resolve({ code, out: (stdout + stderr).trim(), ms: performance.now() - from });
    });
  });
}

/** Every file of the app, with its content. */
function hashes(dir = root): Record<string, string> {
  const all: Record<string, string> = {};
  for (const name of readdirSync(dir)) {
    if (name === "node_modules") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) Object.assign(all, hashes(path));
    else all[path] = createHash("sha256").update(readFileSync(path)).digest("hex");
  }
  return all;
}

async function open(page: Page) {
  await page.goto(app!.url!);
  await expect(page.locator("#visit")).toBeVisible();
}

const labels = (page: Page) => page.locator(CURSOR).allTextContents();

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  root = requireCombo(combo);
  ({ start } = await import(pathToFileURL(join(root, "serve.mjs")).href));
  const server = await start();
  const page = await browser.newPage();
  await warmUp(page, server, [""]);
  await page.close();
  await server.close();
});

test.beforeEach(async () => {
  app = await start();
});

test.afterEach(async ({ page }) => {
  await page.close();
  await app?.close();
});

test("three demo cursors tour the page and leave, and no file changes", async ({ page }) => {
  test.setTimeout(60_000);
  await open(page);
  const before = hashes();

  for (const run of [1, 2]) {
    const result = await demo();
    expect(result, `run ${run}`).toMatchObject({ code: 0 });
    // The command does not stay for the tour.
    expect(result.ms).toBeLessThan(3_000);
    await expect(page.locator(CURSOR)).toHaveCount(3, { timeout: 5_000 });
    for (const label of await labels(page)) expect(label).toContain("demo");

    if (run === 1) {
      expect(await demo()).toMatchObject({ code: 1, out: "A demo is already running." });
      await page.waitForTimeout(2_500);
      await page.screenshot({ path: "e2e/results/demo.png" });
    }
    await expect(page.locator(CURSOR)).toHaveCount(0, { timeout: 15_000 });
  }
  expect(hashes()).toEqual(before);
});

test("saving the file a demo agent is editing takes no longer", async ({ page }) => {
  test.setTimeout(120_000);
  const files = readdirSync(join(root, "src/components")).map((name) => `src/components/${name}`);
  const sent: string[] = [];
  page.on("websocket", (socket) => socket.on("framereceived", ({ payload }) => sent.push(String(payload))));
  await open(page);

  /** From writing the file until the page is told. */
  async function timeSave(file: string): Promise<number> {
    const path = join(root, file);
    const original = readFileSync(path, "utf8");
    const updates = () => sent.filter((text) => text.includes('"type":"update"')).length;
    const before = updates();
    const from = performance.now();
    try {
      writeFileSync(path, `${original}\n`);
      await expect.poll(updates, { intervals: [5], timeout: 5_000 }).toBeGreaterThan(before);
      return performance.now() - from;
    } finally {
      writeFileSync(path, original);
      await page.waitForTimeout(500);
    }
  }

  const editing = () => {
    const state = sent.findLast((text) => text.includes('"pagecrew:state"'));
    const agents: { action: string; phase: string; file: string }[] = state ? JSON.parse(state).data.agents : [];
    return agents.find(({ action, phase, file }) => action === "edit" && phase === "active" && files.includes(file));
  };

  // Vite is slower the first time it sees each file change.
  for (const file of files) await timeSave(file);
  expect(await demo()).toMatchObject({ code: 0 });
  await expect.poll(editing, { intervals: [10], timeout: 10_000 }).toBeDefined();
  const file = editing()!.file;
  const during = await timeSave(file);
  await expect(page.locator(CURSOR)).toHaveCount(0, { timeout: 15_000 });
  const without = await timeSave(file);

  console.log(`save of ${file}: ${during.toFixed(0)} ms during the demo, ${without.toFixed(0)} ms without`);
  expect(during - without).toBeLessThan(100);
});

test("without a page it says to open the app", async () => {
  const result = await demo();

  expect(result).toMatchObject({ code: 1, out: NO_PAGE });
  expect(result.ms).toBeGreaterThan(2_900);
  expect(result.ms).toBeLessThan(5_000);
});

test("without a server here it says to start one", async () => {
  const elsewhere = mkdtempSync(join(tmpdir(), "pagecrew-elsewhere-"));
  try {
    mkdirSync(join(elsewhere, "src"));
    // A server runs, but in another folder.
    expect(await demo(elsewhere)).toMatchObject({ code: 1, out: NO_SERVER });
    await app!.close();
    app = undefined;
    expect(await demo()).toMatchObject({ code: 1, out: NO_SERVER });
  } finally {
    rmSync(elsewhere, { recursive: true, force: true });
  }
});
