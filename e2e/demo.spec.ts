// The real command against a real server and page.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { requireCombo } from "./combo";
import { CLIENT_URL, combo, pauseBetweenSaves, type Server, warmUp, watchNames } from "./harness";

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

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test(`the tour stays on what is on screen, ${viewport.width} px wide`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    const offered: string[][] = [];
    page.on("websocket", (socket) =>
      socket.on("framesent", ({ payload }) => {
        const text = String(payload);
        if (text.includes('"pagecrew:demo-files"')) offered.push(JSON.parse(text).data.files);
      }),
    );
    await open(page);

    expect(await demo()).toMatchObject({ code: 0 });
    expect(offered).toHaveLength(1);
    expect(offered[0].length).toBeGreaterThanOrEqual(3);
    const away = await page.evaluate(
      async ({ files, clientUrl }) => {
        const { resolveFile } = await import(clientUrl);
        const inView = (element: Element) => {
          const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
          return width > 0 && height > 0 && right > 0 && bottom > 0 && left < innerWidth && top < innerHeight;
        };
        return files.filter((file) => !(resolveFile(file) as Element[][]).some((group) => group.some(inView)));
      },
      { files: offered[0], clientUrl: CLIENT_URL },
    );
    expect(away).toEqual([]);

    // Cursors alone would not show that anything is framed.
    const framed = new Set<string>();
    await expect(async () => {
      for (const agent of await page.locator('[data-part="frame"]:not([data-kind="copy"]):visible').all()) {
        framed.add((await agent.getAttribute("data-agent", { timeout: 100 }).catch(() => null)) ?? "");
      }
      framed.delete("");
      expect(framed.size).toBe(3);
    }).toPass({ timeout: 10_000, intervals: [100] });
    await expect(page.locator(CURSOR)).toHaveCount(0, { timeout: 15_000 });
  });
}

for (const viewport of [{ width: 375, height: 667 }, { width: 1100, height: 800 }, { width: 1280, height: 720 }]) {
  test(`no name leaves the window during a demo, ${viewport.width} px wide`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    const outside = await watchNames(page);
    await open(page);
    // Where the three sections are, with their cards against the right edge.
    await page.locator("#visit").evaluate((visit) => scrollTo({ top: visit.getBoundingClientRect().top - innerHeight, behavior: "instant" }));
    expect(await demo()).toMatchObject({ code: 0 });
    await expect(page.locator(CURSOR)).toHaveCount(3, { timeout: 5_000 });
    await expect(page.locator(CURSOR)).toHaveCount(0, { timeout: 15_000 });
    await page.waitForTimeout(400);
    expect(await outside()).toEqual([]);
  });
}

test("with the product modal open the tour is of what the modal shows", async ({ page }) => {
  test.setTimeout(60_000);
  const offered: string[][] = [];
  page.on("websocket", (socket) =>
    socket.on("framesent", ({ payload }) => {
      const text = String(payload);
      if (text.includes('"pagecrew:demo-files"')) offered.push(JSON.parse(text).data.files);
    }),
  );
  await open(page);
  await page.getByRole("button", { name: "View details" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();

  expect(await demo()).toMatchObject({ code: 0 });
  // Only the button is small enough and in view, so the one that fills the screen comes too.
  expect(offered[0]).toEqual(expect.arrayContaining(["src/components/Button.jsx", "src/components/Modal.jsx"]));
  // Every file offered has something inside the modal.
  const inModal = await page.evaluate(
    async ({ files, clientUrl }) => {
      const { resolveFile } = await import(clientUrl);
      return files.map((file) => resolveFile(file).flat().some((one: Element) => one.closest(".backdrop") !== null));
    },
    { files: offered[0], clientUrl: CLIENT_URL },
  );
  expect(inModal).not.toContain(false);
  await expect(page.locator('[data-pagecrew] [data-part="frame"]:visible').first()).toBeVisible({ timeout: 5_000 });
});

// An edit of the demo must not hold back the save of the same file: each one is saved just as
// its edit starts, while the cursor is still on its way, and compared with saves of no demo.
test("saving a file a demo agent is editing takes no longer", async ({ page }) => {
  test.setTimeout(150_000);
  const received: { at: number; text: string }[] = [];
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => received.push({ at: performance.now(), text: String(payload) })),
  );
  await open(page);
  const files = ["components", "sections"].flatMap((dir) =>
    readdirSync(join(root, "src", dir)).map((name) => `src/${dir}/${name}`),
  );

  /** From writing the file until the page is told. */
  async function timeSave(file: string): Promise<number> {
    const path = join(root, file);
    const original = readFileSync(path, "utf8");
    const updates = () => received.filter(({ text }) => text.includes('"type":"update"')).length;
    const before = updates();
    const from = performance.now();
    try {
      writeFileSync(path, `${original}\n`);
      await expect.poll(updates, { intervals: [5], timeout: 5_000 }).toBeGreaterThan(before);
      return performance.now() - from;
    } finally {
      await pauseBetweenSaves();
      writeFileSync(path, original);
      await page.waitForTimeout(400);
    }
  }

  let last = 0;
  /** The file of an edit that has just started, once for each. */
  function starting(): string | undefined {
    const state = received.findLast(({ text }) => text.includes('"pagecrew:state"'));
    if (!state || performance.now() - state.at > 100) return;
    const agents: { action: string; phase: string; file: string; seq: number }[] = JSON.parse(state.text).data.agents;
    const fresh = agents.find(
      ({ action, phase, file, seq }) => action === "edit" && phase === "active" && seq > last && files.includes(file),
    );
    if (fresh) last = fresh.seq;
    return fresh?.file;
  }

  // Vite is slower the first time it sees each file change.
  for (const file of files) await timeSave(file);
  const saved: string[] = [];
  const during: number[] = [];
  for (let run = 0; run < 2; run++) {
    last = 0;
    expect(await demo()).toMatchObject({ code: 0 });
    const end = performance.now() + 9_500;
    while (performance.now() < end) {
      const file = starting();
      if (!file) await page.waitForTimeout(5);
      else {
        saved.push(file);
        during.push(await timeSave(file));
      }
    }
    await expect(page.locator(CURSOR)).toHaveCount(0, { timeout: 15_000 });
  }
  expect(during.length).toBeGreaterThanOrEqual(5);
  const without: number[] = [];
  for (const file of saved) without.push(await timeSave(file));

  const median = (times: number[]) => times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)];
  console.log(
    `median save of ${saved.length}: ${median(during).toFixed(0)} ms during the demo, ${median(without).toFixed(0)} ms without`,
  );
  expect(median(during) - median(without)).toBeLessThan(100);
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
