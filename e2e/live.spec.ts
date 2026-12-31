// Events go through the real hook to a real server, and changes are timed from the moment
// Vite sees them until it tells the page.
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Browser, type BrowserContextOptions, expect, type Page, test } from "@playwright/test";
import type { InlineConfig, ViteDevServer } from "vite";
import type { AgentView } from "../src/shared/types";
import { requireCombo } from "./combo";
import { CLIENT_URL, combo, pauseBetweenSaves, type Server, warmUp } from "./harness";

interface LiveServer extends Server {
  server: ViteDevServer;
}

const STEP = "src/components/Step.jsx";
const LOGO = "src/components/Logo.jsx";
const MAX_HOLD = 700;
const GRACE = 100;
/** What a busy machine may add to a measured time. */
const SLACK = 150;

const home = process.env.PAGECREW_HOME!;
const entries = () => readdirSync(home).filter((name) => name.endsWith(".json"));

let root: string;
let start: (options?: InlineConfig & { plugin?: boolean }) => Promise<LiveServer>;
let app: LiveServer;
let calls = 0;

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
  expect(entries()).toEqual([]);
  app = await start();
});

test.afterEach(async ({ browser }) => {
  // Vite would bring these tabs back when the next server takes the same port.
  for (const context of browser.contexts()) await context.close();
  await app.close();
  expect(entries()).toEqual([]);
});

interface Call {
  file?: string;
  tool?: "Read" | "Edit" | "Write";
  id?: string;
  session?: string;
  home?: string;
}

/** Runs the installed hook as Claude Code does. */
async function hook(name: string, { file = STEP, tool = "Edit", id = `t${++calls}`, session = "s1", home: from = home }: Call = {}): Promise<string> {
  const input = {
    hook_event_name: name,
    session_id: session,
    cwd: root,
    ...(name.includes("ToolUse") && { tool_name: tool, tool_input: { file_path: join(root, file) }, tool_use_id: id }),
  };
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, "node_modules/pagecrew/dist/hook.js")], {
      env: { ...process.env, PAGECREW_HOME: from },
      stdio: ["pipe", "ignore", "ignore"],
    });
    child.on("error", reject).on("exit", () => resolve());
    child.stdin.end(JSON.stringify(input));
  });
  return id;
}

interface Tab {
  page: Page;
  /** What the server sent, and when. */
  received: { at: number; text: string }[];
  sent: string[];
  errors: string[];
  agents(): AgentView[] | undefined;
}

interface TabOptions extends BrowserContextOptions {
  /** Loses what the page says about arrivals. */
  deaf?: boolean;
  hidden?: boolean;
  path?: string;
}

async function openTab(browser: Browser, server: LiveServer, { deaf, hidden, path = "", ...options }: TabOptions = {}): Promise<Tab> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const tab: Tab = {
    page,
    received: [],
    sent: [],
    errors: [],
    agents() {
      const last = this.received.findLast(({ text }) => text.includes('"pagecrew:state"'));
      return last && JSON.parse(last.text).data.agents;
    },
  };
  page.on("pageerror", (error) => tab.errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") tab.errors.push(message.text());
  });
  if (hidden) {
    await page.addInitScript(() => Object.defineProperty(document, "visibilityState", { get: () => "hidden" }));
  }
  await page.routeWebSocket(/./, (socket) => {
    const upstream = socket.connectToServer();
    socket.onMessage((message) => {
      const text = String(message);
      tab.sent.push(text);
      if (!deaf || !text.includes('"pagecrew:arrived"')) upstream.send(message);
    });
    upstream.onMessage((message) => {
      tab.received.push({ at: performance.now(), text: String(message) });
      socket.send(message);
    });
  });
  await page.goto(server.url + path);
  await expect(page.locator("#visit")).toBeVisible();
  // The answer to its hello, which it sends after its status.
  await expect.poll(() => tab.agents()).toBeDefined();
  return tab;
}

/** An event up to 400 ms after a change that had none belongs to it, and putting a file back is one. */
const later = () => new Promise((resolve) => setTimeout(resolve, 450));

const hasArrived = (tab: Tab, seq: number) =>
  tab.sent.some((text) => text.includes('"pagecrew:arrived"') && JSON.parse(text).data.seq >= seq);

/**
 * Edits the copy in .matrix/ and returns how long the change took from Vite to the page.
 * `onChange` runs as soon as Vite sees it. Always puts the file back.
 */
async function timeEdit(tab: Tab, { server }: LiveServer, file: string, onChange?: () => Promise<unknown>): Promise<number> {
  const path = join(root, file);
  const original = readFileSync(path, "utf8");
  const updates = () => tab.received.filter(({ text }) => text.includes('"type":"update"'));
  const write = async (text: string) => {
    const before = updates().length;
    let seen = 0;
    let event: Promise<unknown> | undefined;
    server.watcher.prependOnceListener("change", () => {
      seen = performance.now();
      event = onChange?.();
    });
    writeFileSync(path, text);
    await expect.poll(() => updates().length, { intervals: [20] }).toBe(before + 1);
    await event;
    await pauseBetweenSaves();
    return updates()[before].at - seen;
  };
  try {
    return await write(`${original}// edited\n`);
  } finally {
    onChange = undefined;
    if (readFileSync(path, "utf8") !== original) await write(original);
  }
}

test(`the state reaches the page with relative paths, and again after a reload (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app);
  expect(tab.agents()).toEqual([]);

  await hook("PreToolUse", { tool: "Read" });
  await expect.poll(() => tab.agents()).toMatchObject([{ id: "s1", name: "Ada", type: "main", action: "read", phase: "active", file: STEP }]);

  tab.received.length = 0;
  await tab.page.reload();
  await expect.poll(() => tab.agents()).toMatchObject([{ id: "s1", file: STEP }]);

  // Not part of the app.
  await hook("PreToolUse", { file: "package.json", session: "s2" });
  await hook("PreToolUse", { file: LOGO, session: "s3" });
  await expect.poll(() => tab.agents()?.map(({ id }) => id)).toEqual(["s1", "s3"]);
  await hook("Stop");
  await expect.poll(() => tab.agents()?.map(({ id }) => id)).toEqual(["s3"]);

  const messages = tab.received.map(({ text }) => text).filter((text) => text.includes('"pagecrew:'));
  expect(messages.length).toBeGreaterThanOrEqual(3);
  for (const message of messages) expect(message).not.toContain(root);
  expect(tab.errors).toEqual([]);
});

test(`a held change is let go after 700 ms if nobody arrives (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app, { deaf: true });
  await hook("PreToolUse");
  const waited = await timeEdit(tab, app, STEP);
  expect(waited).toBeGreaterThan(MAX_HOLD - 20);
  expect(waited).toBeLessThan(MAX_HOLD + SLACK);
});

test(`an edit that ends long after it was announced is still held (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app, { deaf: true });
  const id = await hook("PreToolUse");
  await later();
  await hook("PostToolUse", { id });
  expect(await timeEdit(tab, app, STEP)).toBeGreaterThan(MAX_HOLD - 20);
});

test(`a change followed by its event is held too (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app, { deaf: true });
  await hook("PreToolUse", { tool: "Read" });
  const waited = await timeEdit(tab, app, STEP, () => hook("PreToolUse"));
  // The wait for the event is part of the 700 ms.
  expect(waited).toBeGreaterThan(MAX_HOLD - 20);
  expect(waited).toBeLessThan(MAX_HOLD + SLACK);
});

test(`with two tabs, the first arrival is enough (${combo})`, async ({ browser }) => {
  const deaf = await openTab(browser, app, { deaf: true });
  const other = await openTab(browser, app);
  await hook("PreToolUse");
  await expect.poll(() => other.agents()).toMatchObject([{ id: "s1", file: STEP }]);
  await expect.poll(() => deaf.agents()).toEqual(other.agents());
  await expect.poll(() => hasArrived(other, other.agents()![0].seq)).toBe(true);
  expect(await timeEdit(deaf, app, STEP)).toBeLessThan(SLACK);

  // Without the other one, nobody arrives.
  await other.page.context().close();
  await later();
  await hook("PreToolUse");
  expect(await timeEdit(deaf, app, STEP)).toBeGreaterThan(MAX_HOLD - 20);
});

test(`a failed edit holds nothing (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app, { deaf: true });
  const id = await hook("PreToolUse");
  await hook("PostToolUseFailure", { id });
  // Only the wait for an event, since the agent has just been there.
  expect(await timeEdit(tab, app, STEP)).toBeLessThan(GRACE + SLACK);
});

test(`a tab that closes holds nothing (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app, { deaf: true });
  // Never holds, but sees when the change comes.
  const observer = await openTab(browser, app, { hidden: true, deaf: true });
  await tab.page.context().close();
  await expect.poll(() => app.server.ws.clients.size).toBe(1);
  await hook("PreToolUse");
  expect(await timeEdit(observer, app, STEP)).toBeLessThan(SLACK);
});

test(`tabs that show no flight hold nothing (${combo})`, async ({ browser }) => {
  for (const options of [{ hidden: true }, { reducedMotion: "reduce" }] as const) {
    const tab = await openTab(browser, app, { deaf: true, ...options });
    await hook("PreToolUse");
    expect(await timeEdit(tab, app, STEP), JSON.stringify(options)).toBeLessThan(SLACK);
    await tab.page.context().close();
  }
});

test(`a hidden tab, which arrives at once, does not let go what another one holds (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app, { deaf: true });
  const hidden = await openTab(browser, app, { hidden: true });
  await hook("PreToolUse");
  expect(await timeEdit(tab, app, STEP)).toBeGreaterThan(MAX_HOLD - 20);
  expect(hasArrived(hidden, 1)).toBe(true);
});

test(`an edit by hand is not delayed, or 100 ms where an agent has just been (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app);
  await hook("PreToolUse", { file: STEP, tool: "Read" });
  const plain = await start({ plugin: false });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const without: Tab = { page, received: [], sent: [], errors: [], agents: () => [] };
    page.on("websocket", (socket) =>
      socket.on("framereceived", ({ payload }) => without.received.push({ at: performance.now(), text: String(payload) })),
    );
    await warmUp(page, plain, [""]);

    const best = async (measure: () => Promise<number>) => Math.min(await measure(), await measure(), await measure());
    const base = await best(() => timeEdit(without, plain, LOGO));
    const free = await best(() => timeEdit(tab, app, LOGO));
    const known = await best(() => timeEdit(tab, app, STEP));
    console.log(`${combo}: by hand ${base.toFixed(1)} ms without the plugin, ${free.toFixed(1)} with it, ${known.toFixed(1)} after a read`);
    expect(Math.abs(free - base)).toBeLessThan(50);
    expect(known - base).toBeGreaterThan(GRACE - 20);
    expect(known - base).toBeLessThan(GRACE + 50);
    await context.close();
  } finally {
    await plain.close();
  }
});

for (const [name, config] of [
  ["a base", { base: "/app/" }],
  ["every address", { server: { host: true } }],
] as const) {
  test(`works with ${name} (${combo})`, async ({ browser }) => {
    const server = await start(config);
    try {
      if ("base" in config) expect(server.url).toMatch(/\/app\/$/);
      const tab = await openTab(browser, server);
      await hook("PreToolUse");
      await expect.poll(() => tab.agents()).toMatchObject([{ file: STEP }]);
      expect(tab.errors).toEqual([]);
    } finally {
      await server.close();
    }
  });
}

test(`works from a root reached through a link (${combo})`, async ({ browser }) => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "pagecrew-link-")));
  const link = join(folder, "app");
  symlinkSync(root, link);
  // Vite 5 does not serve the real files of a linked root unless told to, with or without pagecrew.
  const server = await start({ root: link, server: { fs: { allow: [link, root] } } });
  try {
    const tab = await openTab(browser, server, { deaf: true });
    await hook("PreToolUse");
    await expect.poll(() => tab.agents()).toMatchObject([{ file: STEP }]);
    const count = await tab.page.evaluate(async ([url, file]) => (await import(url)).resolveFile(file).length, [CLIENT_URL, STEP]);
    expect(count).toBeGreaterThan(0);
    for (const { text } of tab.received.filter(({ text }) => text.includes('"pagecrew:'))) {
      expect(text).not.toContain(root);
      expect(text).not.toContain(link);
    }
  } finally {
    await server.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test(`the page works without hot updates (${combo})`, async ({ browser }) => {
  const server = await start({ server: { hmr: false } });
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(server.url);
    await expect(page.locator("#visit")).toBeVisible();
    await page.evaluate((url) => import(url), CLIENT_URL);
    expect(errors).toEqual([]);
  } finally {
    await page.close();
    await server.close();
  }
});

test(`a restart leaves one working receiver, and closing none (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, app, { deaf: true });
  const [before] = entries();
  await app.server.restart();
  expect(entries()).toHaveLength(1);
  expect(entries()).not.toEqual([before]);

  // Vite reloads the page when the server is back.
  tab.received.length = 0;
  await expect.poll(() => tab.agents(), { timeout: 15_000 }).toEqual([]);
  await hook("PreToolUse");
  await expect.poll(() => tab.agents()).toMatchObject([{ file: STEP }]);
  expect(await timeEdit(tab, app, STEP)).toBeGreaterThan(MAX_HOLD - 20);

  await app.close();
  expect(entries()).toEqual([]);
});

test(`two servers in one process are independent (${combo})`, async ({ browser }) => {
  const second = await start({ server: { middlewareMode: true, watch: null } });
  expect(entries()).toHaveLength(2);
  await second.close();
  expect(entries()).toHaveLength(1);
  const tab = await openTab(browser, app);
  await hook("PreToolUse");
  await expect.poll(() => tab.agents()).toMatchObject([{ file: STEP }]);
});

test(`Vite works, with one warning, if the receiver cannot start (${combo})`, async ({ browser }) => {
  const folder = mkdtempSync(join(tmpdir(), "pagecrew-unsafe-"));
  const unsafe = join(folder, "home");
  mkdirSync(unsafe);
  chmodSync(unsafe, 0o777);
  const warnings: string[] = [];
  const customLogger = {
    info() {},
    warn: (message: string) => void warnings.push(message),
    warnOnce() {},
    error: (message: string) => void warnings.push(message),
    clearScreen() {},
    hasErrorLogged: () => false,
    hasWarned: false,
  };
  let server: LiveServer | undefined;
  try {
    process.env.PAGECREW_HOME = unsafe;
    server = await start({ customLogger });
  } finally {
    process.env.PAGECREW_HOME = home;
  }
  const page = await browser.newPage();
  try {
    expect(warnings.filter((message) => message.includes("[pagecrew]"))).toHaveLength(1);
    expect(readdirSync(unsafe)).toEqual([]);
    await page.goto(server.url);
    await expect(page.locator("#visit")).toBeVisible();
    expect(await page.content()).not.toContain("pagecrew:client");
  } finally {
    await page.close();
    await server.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test(`server code has no trace of pagecrew (${combo})`, async () => {
  const module = await app.server.ssrLoadModule(`/${STEP}`);
  expect(module.default).toBeInstanceOf(Function);
  const result = await app.server.transformRequest(`/${STEP}`, { ssr: true });
  expect(result?.code).toContain("step");
  expect(result?.code.toLowerCase()).not.toContain("pagecrew:");
  expect(result?.code).not.toContain("_pagecrew");
});
