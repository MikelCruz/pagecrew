// The cursors and frames, measured in the page. Events go through the real hook.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Browser, type BrowserContextOptions, expect, type Page, test } from "@playwright/test";
import type { ViteDevServer } from "vite";
import { pickServers, toEvent } from "../src/hook/route";
import { listServers } from "../src/plugin/registry";
import { requireCombo } from "./combo";
import { CLIENT_URL, combo, pauseBetweenSaves, type Server, warmUp, watchNames } from "./harness";

interface LiveServer extends Server {
  server: ViteDevServer;
}

const STEP = "src/components/Step.jsx";
const LOGO = "src/components/Logo.jsx";
const CARD = "src/components/ProductCard.jsx";
const FOOTER = "src/components/Footer.jsx";
const CSS = "src/styles.css";

let root: string;
let start: () => Promise<LiveServer>;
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
  app = await start();
});
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
  await app.close();
});

interface Call {
  file?: string;
  tool?: "Read" | "Edit";
  id?: string;
  session?: string;
  agent?: string;
  type?: string;
}

async function hook(name: string, { file = STEP, tool = "Edit", id = `o${++calls}`, session = "s1", agent, type }: Call = {}): Promise<string> {
  const input = {
    hook_event_name: name,
    session_id: session,
    cwd: root,
    agent_id: agent,
    agent_type: type,
    ...(name.includes("ToolUse") && { tool_name: tool, tool_input: { file_path: join(root, file) }, tool_use_id: id }),
  };
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, "node_modules/pagecrew/dist/hook.js")], {
      stdio: ["pipe", "ignore", "ignore"],
    });
    child.on("error", reject).on("exit", () => resolve());
    child.stdin.end(JSON.stringify(input));
  });
  return id;
}

interface Tab {
  page: Page;
  /** `seq` of each arrival the page has reported, by agent. */
  arrivals: { id: string; seq: number; at: number }[];
  updates: number[];
  /** Times the state has reached the page. */
  states: number;
  /** When each state arrived, with the highest `seq` in it. */
  stateTimes: { seq: number; at: number }[];
  errors: string[];
  warnings: string[];
}

async function openTab(browser: Browser, options: BrowserContextOptions = {}): Promise<Tab> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const tab: Tab = { page, arrivals: [], updates: [], states: 0, stateTimes: [], errors: [], warnings: [] };
  let ready = false;
  page.on("pageerror", (error) => tab.errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") tab.errors.push(message.text());
    if (message.type() === "warning") tab.warnings.push(message.text());
  });
  page.on("websocket", (socket) => {
    socket.on("framesent", ({ payload }) => {
      const message = JSON.parse(String(payload));
      if (message.event === "pagecrew:arrived") tab.arrivals.push({ ...message.data, at: performance.now() });
    });
    socket.on("framereceived", ({ payload }) => {
      if (String(payload).includes('"type":"update"')) tab.updates.push(performance.now());
      if (String(payload).includes('"pagecrew:state"')) {
        ready = true;
        tab.states++;
        const agents: { seq: number }[] = JSON.parse(String(payload)).data.agents;
        tab.stateTimes.push({ seq: Math.max(0, ...agents.map(({ seq }) => seq)), at: performance.now() });
      }
    });
  });
  await page.goto(app.url);
  await expect(page.locator("#visit")).toBeVisible();
  await expect.poll(() => ready).toBe(true);
  return tab;
}

const cursor = (page: Page, agent = "s1") => page.locator(`[data-part="cursor"][data-agent="${agent}"]`);
const frame = (page: Page, agent = "s1") => page.locator(`[data-part="frame"][data-agent="${agent}"]:not([data-kind="copy"]):visible`);
const copies = (page: Page) => page.locator('[data-part="frame"][data-kind="copy"]');
const landed = (page: Page, agent = "s1") => expect(cursor(page, agent)).not.toHaveAttribute("data-place", "flying");

/** Largest difference between the frame and the union of the first element matching `selector`. */
const offset = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const shadow = document.querySelector("[data-pagecrew]")!.shadowRoot!;
    const a = shadow.querySelector('[data-part="frame"]:not([data-kind="copy"])')!.getBoundingClientRect();
    const b = document.querySelector(selector)!.getBoundingClientRect();
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.width - b.width), Math.abs(a.height - b.height));
  }, selector);

/** Every pair of labels and name tags that cover each other, and those that leave the screen. */
const clashes = (page: Page) =>
  page.evaluate(() => {
    const shadow = document.querySelector("[data-pagecrew]")!.shadowRoot!;
    const found = [...shadow.querySelectorAll<HTMLElement>(".label, .tag")]
      .map((element) => ({ text: element.textContent, rect: element.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0);
    const bad: string[] = [];
    found.forEach(({ text, rect: a }, i) => {
      if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) bad.push(`${text} off screen`);
      for (const { text: other, rect: b } of found.slice(i + 1)) {
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) bad.push(`${text} over ${other}`);
      }
    });
    return { labels: found.length, bad };
  });

/** Puts the first match in the middle of the window. */
const show = (page: Page, selector: string) =>
  page.evaluate((selector) => document.querySelector(selector)!.scrollIntoView({ block: "center", behavior: "instant" }), selector);

/** Writes a file of the app, waits for `check`, and puts it back. */
async function edit<T>(tab: Tab, file: string, change: (text: string) => string, check: () => Promise<T>): Promise<T> {
  const path = join(root, file);
  const original = readFileSync(path, "utf8");
  const before = tab.updates.length;
  try {
    writeFileSync(path, change(original));
    await expect.poll(() => tab.updates.length, { intervals: [10] }).toBeGreaterThan(before);
    return await check();
  } finally {
    await pauseBetweenSaves();
    writeFileSync(path, original);
    await expect.poll(() => tab.updates.length).toBeGreaterThan(before + 1);
    await pauseBetweenSaves();
  }
}

test(`the frame matches its component, also after scrolling and resizing (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await hook("PreToolUse");
  await landed(tab.page);
  await expect(frame(tab.page)).toHaveAttribute("data-kind", "edit");
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "component");
  await expect(cursor(tab.page).locator(".who")).toHaveText("Ada · main");
  await expect.poll(() => offset(tab.page, ".step")).toBeLessThanOrEqual(2);
  await tab.page.mouse.wheel(0, 90);
  await expect.poll(() => offset(tab.page, ".step")).toBeLessThanOrEqual(2);
  await tab.page.setViewportSize({ width: 700, height: 800 });
  await show(tab.page, ".step");
  await expect.poll(() => offset(tab.page, ".step")).toBeLessThanOrEqual(2);
  expect(tab.errors).toEqual([]);
});

test(`repeated components get one frame and faint outlines, 12 at most (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".card");
  await hook("PreToolUse", { file: CARD, tool: "Read" });
  await expect(frame(tab.page)).toHaveCount(1);
  await expect(copies(tab.page)).toHaveCount(3);
  await hook("PreToolUse", { file: CARD });
  const more = 'products.push(...Array.from({ length: 16 }, (_, i) => ({ ...products[0], id: `x${i}` })));';
  await edit(tab, "src/data/products.js", (text) => `${text}${more}\n`, async () => {
    await expect(copies(tab.page)).toHaveCount(12);
  });
});

test(`out of view there is an arrow at the edge and the page stays put (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await hook("PreToolUse", { file: FOOTER });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "edge");
  await expect(cursor(tab.page).locator(".tag")).toContainText("Footer.jsx");
  await expect(frame(tab.page)).toHaveCount(0);
  expect(await tab.page.evaluate(() => scrollY)).toBe(0);
  await expect.poll(() => tab.arrivals.map(({ seq }) => seq)).toEqual([1]);
});

test(`with nothing to frame the cursor waits at the side (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await hook("PreToolUse", { file: CSS });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
  await expect(cursor(tab.page).locator(".tag")).toContainText("styles.css");
  await expect(frame(tab.page)).toHaveCount(0);
  await expect.poll(() => tab.arrivals.map(({ seq }) => seq)).toEqual([1]);
});

test(`clicks and focus go through the layer, also over a modal dialog (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".card");
  await hook("PreToolUse", { file: CARD });
  await landed(tab.page);
  await tab.page.evaluate(() => {
    document.querySelector(".card button")!.addEventListener("click", () => Object.assign(window, { clicked: true }));
    document.querySelector<HTMLElement>(".card a, .card button:nth-of-type(2)")!.focus();
  });
  const focused = await tab.page.evaluate(() => document.activeElement!.textContent);
  const box = (await tab.page.locator(".card button").first().boundingBox())!;
  await tab.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await tab.page.evaluate(() => "clicked" in window)).toBe(true);
  await hook("PreToolUse", { file: LOGO, session: "s2" });
  await expect(cursor(tab.page, "s2")).toBeAttached();
  expect(await tab.page.evaluate(() => document.activeElement!.closest("[data-pagecrew]"))).toBeNull();
  expect(focused).toBeTruthy();

  await tab.page.evaluate(() => {
    const dialog = document.createElement("dialog");
    dialog.style.cssText = "width:100vw;height:100vh;max-width:none;max-height:none";
    dialog.innerHTML = "<button style='position:absolute;inset:0;width:100%;height:100%'>Inside</button>";
    dialog.querySelector("button")!.onclick = () => Object.assign(window, { inside: true });
    document.body.append(dialog);
    dialog.showModal();
  });
  // Everything outside a modal dialog is inert, so hit testing cannot tell. What is painted can:
  // where a name tag is, the screen changes when the layer is taken away.
  const painted = async () => {
    const clip = (await tab.page.locator('[data-part="cursor"][data-agent="s1"] .tag').boundingBox())!;
    const withLayer = await tab.page.screenshot({ clip });
    const style = await tab.page.addStyleTag({ content: "[data-pagecrew] { visibility: hidden }" });
    await tab.page.evaluate(() => document.querySelector<HTMLElement>("[data-pagecrew]")!.style.setProperty("visibility", "hidden", "important"));
    const without = await tab.page.screenshot({ clip });
    await tab.page.evaluate(() => document.querySelector<HTMLElement>("[data-pagecrew]")!.style.removeProperty("visibility"));
    await style.evaluate((node) => (node as Element).remove());
    return !withLayer.equals(without);
  };
  await expect.poll(painted).toBe(true);
  await tab.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await tab.page.evaluate(() => "inside" in window)).toBe(true);
  expect(tab.errors).toEqual([]);
});

test(`with reduced motion everything is in place from the first frame (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, { reducedMotion: "reduce" });
  await show(tab.page, ".step");
  await tab.page.evaluate(() => {
    const places: string[] = [];
    Object.assign(window, { places });
    const look = () => {
      const found = document.querySelector("[data-pagecrew]")?.shadowRoot?.querySelector('[data-part="cursor"]');
      if (found) places.push(`${found.getAttribute("data-place")} ${(found as HTMLElement).style.transform}`);
      requestAnimationFrame(look);
    };
    look();
  });
  await hook("PreToolUse");
  await expect(frame(tab.page)).toBeVisible();
  await tab.page.waitForTimeout(200);
  const places = await tab.page.evaluate(() => (window as unknown as { places: string[] }).places);
  expect(places[0]).toContain("component");
  expect(new Set(places).size).toBe(1);
});

test(`without agents there is no layer and no frame requested (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await tab.page.evaluate(() => {
    const real = window.requestAnimationFrame.bind(window);
    Object.assign(window, { frames_: 0 });
    window.requestAnimationFrame = (callback) => {
      (window as unknown as { frames_: number }).frames_++;
      return real(callback);
    };
  });
  const count = () => tab.page.evaluate(() => (window as unknown as { frames_: number }).frames_);
  const idle = async () => {
    const before = await count();
    await tab.page.waitForTimeout(300);
    return (await count()) - before;
  };
  await expect(tab.page.locator("[data-pagecrew]")).toHaveCount(0);
  expect(await idle()).toBe(0);
  await hook("PreToolUse");
  await expect(cursor(tab.page)).toBeAttached();
  expect(await idle()).toBeGreaterThan(5);
  await hook("Stop");
  await expect(tab.page.locator("[data-pagecrew]")).toHaveCount(0);
  expect(await idle()).toBe(0);
});

test(`a component that unmounts loses its frame at once (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await hook("PreToolUse");
  await landed(tab.page);
  await edit(tab, "src/sections/Process.jsx", (text) => text.replace(/<StepList>[\s\S]*<\/StepList>/, "<span />"), async () => {
    await expect(tab.page.locator(".step")).toHaveCount(0);
    await expect(frame(tab.page)).toHaveCount(0, { timeout: 300 });
    await expect(cursor(tab.page)).toHaveAttribute("data-place", "side", { timeout: 300 });
  });
});

test(`one arrival per seq, when the flight ends, and a post does not restart it (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  const id = await hook("PreToolUse");
  await hook("PostToolUse", { id });
  await expect.poll(() => tab.arrivals.length).toBeGreaterThan(0);
  await landed(tab.page);
  await tab.page.waitForTimeout(300);
  const seqs = tab.arrivals.map(({ seq }) => seq);
  expect(new Set(seqs).size).toBe(seqs.length);
  expect(Math.max(...seqs)).toBe(2);
});

/** Sends what the hook would, without the time Node takes to start, which counts against the 100 ms wait. */
function post(call: { session: string; file: string }): Promise<void> {
  const event = toEvent({
    hook_event_name: "PreToolUse",
    session_id: call.session,
    cwd: root,
    tool_name: "Edit",
    tool_input: { file_path: join(root, call.file) },
    tool_use_id: `o${++calls}`,
  })!;
  const servers = pickServers(event, listServers());
  expect(servers).toHaveLength(1);
  const [{ port, token }] = servers;
  return fetch(`http://127.0.0.1:${port}/event`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Pagecrew-Token": token },
    body: JSON.stringify(event),
  }).then((response) => void expect(response.ok).toBe(true));
}

/** A held change can only be judged if its event reached the page in time and the page kept drawing. */
const LATEST_STATE_MS = 100;
const LONGEST_GAP_MS = 200;

test(`a change that waits goes right after the cursor lands (${combo})`, async ({ browser }) => {
  const attempt = async (session: string) => {
    const tab = await openTab(browser);
    await show(tab.page, ".step");
    // Read first, so that the change waits for its event, and then go far away.
    await hook("PreToolUse", { tool: "Read", session });
    await hook("PreToolUse", { tool: "Read", file: CSS, session });
    await expect(cursor(tab.page, session)).toHaveAttribute("data-place", "side");
    await tab.page.evaluate(() => {
      let last = performance.now();
      Object.assign(window, { gap: 0 });
      const look = () => {
        const now = performance.now();
        const found = window as unknown as { gap: number };
        found.gap = Math.max(found.gap, now - last);
        last = now;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    const path = join(root, STEP);
    const original = readFileSync(path, "utf8");
    let seen = 0;
    let states = 0;
    let sent: Promise<void> | undefined;
    app.server.watcher.prependOnceListener("change", () => {
      seen = performance.now();
      states = tab.stateTimes.length;
      sent = post({ session, file: STEP });
    });
    try {
      writeFileSync(path, `${original}// held\n`);
      await expect.poll(() => tab.updates.length, { intervals: [10] }).toBe(1);
      await sent;
      await expect.poll(() => tab.stateTimes.length).toBeGreaterThan(states);
      const state = tab.stateTimes[states];
      const gap = await tab.page.evaluate(() => (window as unknown as { gap: number }).gap);
      return {
        state: state.at - seen,
        gap,
        arrival: tab.arrivals.find(({ seq }) => seq === state.seq),
        update: tab.updates[0],
        seen,
      };
    } finally {
      await pauseBetweenSaves();
      writeFileSync(path, original);
      await expect.poll(() => tab.updates.length).toBeGreaterThan(1);
      await hook("SessionEnd", { session });
      await tab.page.context().close();
    }
  };

  const tries: Awaited<ReturnType<typeof attempt>>[] = [];
  const met = ({ state, gap }: (typeof tries)[number]) => state <= LATEST_STATE_MS && gap <= LONGEST_GAP_MS;
  do tries.push(await attempt(`w${tries.length}`));
  while (!met(tries.at(-1)!) && tries.length < 4);
  const measured = tries.map(({ state, gap }) => `state ${state.toFixed(0)} ms, gap ${gap.toFixed(0)} ms`).join("; ");
  const last = tries.at(-1)!;
  expect(met(last), `never a fair run: ${measured}`).toBe(true);
  const { arrival, update, seen } = last;
  expect(arrival, measured).toBeDefined();
  expect(update).toBeGreaterThanOrEqual(arrival!.at);
  expect(arrival!.at - seen).toBeGreaterThan(150);
  expect(update - seen).toBeLessThan(680);
  expect(update - arrival!.at).toBeLessThan(100);
});

test(`the edit frame is still there 1.5 s after a held reload (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  const id = await hook("PreToolUse");
  await edit(tab, STEP, (text) => text.replace('<li className="step">', '<li className="step" data-new>'), async () => {
    await hook("PostToolUse", { id });
    await expect(tab.page.locator(".step[data-new]").first()).toBeAttached();
    await tab.page.waitForTimeout(1500);
    await expect(frame(tab.page)).toBeVisible();
    await expect.poll(() => offset(tab.page, ".step")).toBeLessThanOrEqual(2);
    await expect(frame(tab.page)).toHaveCount(0, { timeout: 1500 });
  });
});

test(`no frame is painted over a name or an arrow (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, { viewport: { width: 800, height: 600 } });
  await tab.page.addStyleTag({ content: ".step:first-child{position:fixed;inset:12px;z-index:5;background:#fff}" });
  for (const session of ["s1", "s2"]) await hook("PreToolUse", { session });
  for (const agent of ["s1", "s2"]) await expect(frame(tab.page, agent)).toBeVisible();
  for (const agent of ["s1", "s2"]) await landed(tab.page, agent);
  // The layer ignores the mouse, so what is on top is told by the order of painting.
  const painted = await tab.page.evaluate(() => {
    const shadow = document.querySelector("[data-pagecrew]")!.shadowRoot!;
    const all = [...shadow.querySelectorAll<HTMLElement>("*")];
    const at = (selector: string) => all.flatMap((element, index) => (element.matches(selector) ? [index] : []));
    return {
      lastFrame: Math.max(...at(".frame, .frame *")),
      firstName: Math.min(...at(".tag, .label, .arrow")),
      layered: all.filter((element) => element.localName !== "style" && getComputedStyle(element).zIndex !== "auto").length,
    };
  });
  expect(painted.firstName).toBeGreaterThan(painted.lastFrame);
  expect(painted.layered).toBe(0);
});

test(`a file name stays in a window that shrinks under its frame (${combo})`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
  const page = await context.newPage();
  const outside = await watchNames(page);
  await page.goto(app.url);
  await expect(page.locator("#visit")).toBeVisible();
  // Held by its left side, so the frame stays as it is while the window loses its right part.
  await page.addStyleTag({ content: ".step:first-child{position:fixed;left:300px;top:200px;width:40px;height:40px;overflow:hidden}" });
  await hook("PreToolUse");
  await landed(page);
  await expect(frame(page)).toBeVisible();
  expect(await outside()).toEqual([]);
  await page.setViewportSize({ width: 350, height: 600 });
  await page.waitForTimeout(400);
  await expect(frame(page)).toBeVisible();
  expect((await outside()).filter((found) => found.includes(" label:"))).toEqual([]);
});

test(`a compact name reaches its full size without a jump at 375 px (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, { viewport: { width: 375, height: 720 } });
  await show(tab.page, ".step");
  const type = "a-very-long-agent-type-that-does-not-fit-on-a-phone";
  await hook("PreToolUse", { agent: "long", type });
  await hook("PreToolUse", { session: "s2" });
  const long = "s1/long";
  for (const agent of [long, "s2"]) await landed(tab.page, agent);
  await expect(cursor(tab.page, long)).toHaveClass(/compact/);
  await tab.page.waitForTimeout(400);
  await tab.page.evaluate((agent) => {
    const tag = document.querySelector("[data-pagecrew]")!.shadowRoot!.querySelector(`[data-agent="${agent}"] .tag`)!;
    const boxes: number[][] = [];
    const each = () => {
      // After the callbacks of the frame, which are the ones that write.
      setTimeout(() => {
        const { x, y, width } = tag.getBoundingClientRect();
        boxes.push([x, y, width]);
      });
      if (boxes.length < 60) requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
    Object.assign(window, { boxes });
  }, long);
  await hook("Stop", { session: "s2" });
  await expect(cursor(tab.page, long)).not.toHaveClass(/compact/);
  await tab.page.waitForTimeout(1_200);
  const boxes = await tab.page.evaluate(() => (window as unknown as { boxes: number[][] }).boxes);
  const steps = boxes.slice(1).map(([x], i) => Math.abs(x - boxes[i][0]));
  expect(boxes[0][0] - boxes.at(-1)![0]).toBeGreaterThan(80);
  expect(Math.max(...steps)).toBeLessThan(30);
});

for (const width of [375, 1280]) {
  test(`three agents on one component do not cover each other at ${width} px (${combo})`, async ({ browser }) => {
    const tab = await openTab(browser, { viewport: { width, height: 720 } });
    await show(tab.page, ".step");
    for (const [session, file] of [["s1", STEP], ["s2", STEP], ["s3", STEP]]) await hook("PreToolUse", { session, file });
    for (const agent of ["s1", "s2", "s3"]) await landed(tab.page, agent);
    expect(await clashes(tab.page)).toEqual({ labels: 6, bad: [] });
    for (const [session, file] of [["s1", CSS], ["s2", CSS], ["s3", CSS]]) await hook("PreToolUse", { session, file });
    for (const agent of ["s1", "s2", "s3"]) await expect(cursor(tab.page, agent)).toHaveAttribute("data-place", "side");
    expect((await clashes(tab.page)).bad).toEqual([]);
    for (const session of ["s1", "s2", "s3"]) await hook("PreToolUse", { session, file: FOOTER });
    for (const agent of ["s1", "s2", "s3"]) await expect(cursor(tab.page, agent)).toHaveAttribute("data-place", "edge");
    expect((await clashes(tab.page)).bad).toEqual([]);
  });
}

test(`an agent type with HTML in it shows as text (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await hook("PreToolUse", { agent: "a1", type: "<img src=x>" });
  const tag = tab.page.locator('[data-part="cursor"] .tag');
  await expect(tag).toContainText("<img src=x>");
  await expect(tag.locator("img")).toHaveCount(0);
});

test(`if the layer fails it goes away, and a save is not held (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await tab.page.evaluate(() => {
    Element.prototype.attachShadow = () => {
      throw new Error("broken");
    };
  });
  await hook("PreToolUse");
  await expect.poll(() => tab.arrivals.length).toBe(1);
  await expect(tab.page.locator("[data-pagecrew]")).toHaveCount(0);
  const before = performance.now();
  await edit(tab, STEP, (text) => `${text}// free\n`, async () => expect(tab.updates[0] - before).toBeLessThan(400));
  await hook("PreToolUse", { file: LOGO });
  await expect.poll(() => tab.arrivals.length).toBe(2);
  expect(tab.warnings.filter((text) => text.includes("[pagecrew]"))).toHaveLength(1);
  expect(tab.errors).toEqual([]);
});

test(`after a reload agents are put in place without a flight, and a finished read has no frame (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await hook("PreToolUse", { file: STEP });
  const id = await hook("PreToolUse", { file: LOGO, tool: "Read", session: "s2" });
  await hook("PostToolUse", { file: LOGO, tool: "Read", session: "s2", id });
  await expect(cursor(tab.page, "s2")).toBeAttached();
  await tab.page.addInitScript(() => {
    const places = new Set<string>();
    Object.assign(window, { places });
    const look = () => {
      const shadow = document.querySelector("[data-pagecrew]")?.shadowRoot;
      for (const found of shadow?.querySelectorAll<HTMLElement>('[data-part="cursor"]') ?? []) places.add(found.dataset.place!);
      requestAnimationFrame(look);
    };
    look();
  });
  await tab.page.reload();
  await expect(cursor(tab.page)).toBeAttached();
  await show(tab.page, ".step");
  await expect(frame(tab.page)).toHaveAttribute("data-kind", "edit");
  await expect(frame(tab.page, "s2")).toHaveCount(0);
  expect(await tab.page.evaluate(() => [...(window as unknown as { places: Set<string> }).places])).not.toContain("flying");
});

test(`a tab that becomes visible says so and then who has arrived (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  const sent: string[] = [];
  tab.page.on("websocket", (socket) => socket.on("framesent", ({ payload }) => sent.push(String(payload))));
  await tab.page.reload();
  const see = (state: string) =>
    tab.page.evaluate((state) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
      document.dispatchEvent(new Event("visibilitychange"));
    }, state);
  await expect.poll(() => sent.some((text) => text.includes("pagecrew:hello"))).toBe(true);
  await see("hidden");
  await hook("PreToolUse");
  const arrivals = () => sent.filter((text) => text.includes("pagecrew:arrived"));
  await expect.poll(() => arrivals().length).toBe(1);
  sent.length = 0;
  await see("visible");
  await expect.poll(() => arrivals().length).toBe(1);
  expect(sent.map((text) => JSON.parse(text).event).filter((event) => event?.startsWith("pagecrew:"))).toEqual(["pagecrew:status", "pagecrew:arrived"]);
});

test(`an agent that leaves in mid-flight is reported as arrived (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  // The flight never gets a second frame.
  await tab.page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
  });
  await hook("PreToolUse");
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "flying");
  expect(tab.arrivals).toEqual([]);
  await hook("Stop");
  await expect.poll(() => tab.arrivals.map(({ seq }) => seq)).toEqual([1]);
});

test(`a frame is cut by its scroller, and an element without a box is still framed (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await tab.page.addStyleTag({ content: ".grid{display:block!important;height:120px;overflow:auto} .step{display:contents}" });
  await show(tab.page, ".grid");
  await hook("PreToolUse", { file: CARD });
  await landed(tab.page);
  expect((await frame(tab.page).boundingBox())!.height).toBeLessThanOrEqual(121);
  // The chosen card scrolled just out of its container, still within the window.
  await tab.page.evaluate(() => {
    const grid = document.querySelector<HTMLElement>(".grid")!;
    grid.scrollTop = document.querySelector<HTMLElement>(".card")!.offsetHeight + 20;
  });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
  await expect(frame(tab.page)).toHaveCount(0);

  await show(tab.page, "#visit");
  await tab.page.evaluate(() => document.querySelector(".step strong")!.scrollIntoView({ block: "center", behavior: "instant" }));
  await hook("PreToolUse", { file: STEP });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "component");
  expect((await frame(tab.page).boundingBox())!.height).toBeGreaterThan(20);
});

interface Sample {
  x: number;
  y: number;
  turn: number;
  place: string;
  label: string;
  /** Where the name is from the tip. */
  tag: [number, number];
}

/** From now on frames and the clock move only when told, so every frame of a motion can be read. */
const byHand = (page: Page) =>
  page.evaluate(() => {
    let now = performance.now();
    const queue: FrameRequestCallback[] = [];
    performance.now = () => now;
    window.requestAnimationFrame = (callback) => queue.push(callback);
    const numbers = (text = "") => (text.match(/-?[\d.]+/g) ?? []).map(Number);
    const look = () => {
      const shadow = document.querySelector("[data-pagecrew]")?.shadowRoot;
      const found: Record<string, Sample> = {};
      for (const cursor of shadow?.querySelectorAll<HTMLElement>('[data-part="cursor"]') ?? []) {
        const id = cursor.dataset.agent!;
        const [x, y] = numbers(cursor.style.transform);
        const [turn = 0] = numbers(cursor.querySelector<HTMLElement>(".arrow")!.style.transform);
        const label = shadow!.querySelector<HTMLElement>(`[data-part="label"][data-agent="${id}"]`)!;
        found[id] = { x, y, turn, place: cursor.dataset.place!, label: label.hidden ? "" : label.style.transform,
          tag: numbers(cursor.querySelector<HTMLElement>(".tag")!.style.transform) as [number, number] };
      }
      return found;
    };
    Object.assign(window, {
      step: (count: number) => {
        const samples = [look()];
        for (let i = 0; i < count; i++) {
          now += 16;
          for (const callback of queue.splice(0)) callback(now);
          samples.push(look());
        }
        return samples;
      },
    });
  });

const step = (page: Page, count: number) =>
  page.evaluate((count) => (window as unknown as { step(count: number): Record<string, Sample>[] }).step(count), count);

/** Sends an event and waits until the page has it. */
async function send(tab: Tab, name: string, call: Call = {}): Promise<void> {
  const before = tab.states;
  await hook(name, call);
  await expect.poll(() => tab.states, { intervals: [10] }).toBeGreaterThan(before);
}

const pairs = <T>(list: T[]) => list.slice(1).map((next, i) => [list[i], next] as const);
const flying = (samples: Record<string, Sample>[], id = "s1") => samples.filter((sample) => sample[id]?.place === "flying").length;
/** Longest distance a cursor, or its label, covers from one frame to the next. */
const longestStep = (samples: Record<string, Sample>[], id: string) =>
  Math.max(
    ...pairs(samples).map(([a, b]) => {
      const [p, q] = [a[id].label.match(/-?[\d.]+/g), b[id].label.match(/-?[\d.]+/g)];
      return Math.max(Math.hypot(b[id].x - a[id].x, b[id].y - a[id].y), p && q ? Math.hypot(+q[0] - +p[0], +q[1] - +p[1]) : 0);
    }),
  );

test(`a burst of reads keeps the momentum of the cursor (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await byHand(tab.page);
  await send(tab, "PreToolUse", { tool: "Read" });
  await step(tab.page, 60);
  await send(tab, "PreToolUse", { tool: "Read", file: FOOTER });
  const before = await step(tab.page, 8);
  // Back up, against the way it is going.
  await send(tab, "PreToolUse", { tool: "Read", file: CSS });
  const after = await step(tab.page, 1);
  const heading = (a: Record<string, Sample>, b: Record<string, Sample>) => Math.atan2(b.s1.y - a.s1.y, b.s1.x - a.s1.x);
  const change = heading(after[0], after[1]) - heading(before.at(-2)!, before.at(-1)!);
  expect(Math.abs(Math.atan2(Math.sin(change), Math.cos(change)))).toBeLessThan(0.5);
});

test(`a post in mid-flight does not restart it (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await byHand(tab.page);
  await send(tab, "PreToolUse", { tool: "Read" });
  await step(tab.page, 60);
  const trip = async (post: boolean) => {
    const id = `trip${++calls}`;
    await send(tab, "PreToolUse", { file: FOOTER, id });
    const start = await step(tab.page, 10);
    if (post) await send(tab, "PostToolUse", { file: FOOTER, id });
    const frames = flying(start) + flying((await step(tab.page, 60)).slice(1));
    await send(tab, "PreToolUse", { tool: "Read" });
    await step(tab.page, 60);
    return frames;
  };
  expect(Math.abs((await trip(true)) - (await trip(false)))).toBeLessThanOrEqual(1);
});

test(`the edge arrow turns the short way, and turns back (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await byHand(tab.page);
  await send(tab, "PreToolUse");
  await step(tab.page, 60);
  for (const file of [FOOTER, STEP, LOGO, STEP]) {
    await send(tab, "PreToolUse", { file });
    const turns = (await step(tab.page, 45)).map((sample) => sample.s1.turn);
    const moves = pairs(turns).map(([a, b]) => Math.abs(b - a));
    expect(Math.max(...moves), file).toBeLessThan(0.6);
    expect(moves.reduce((a, b) => a + b, 0), file).toBeLessThan(Math.PI + 0.05);
    // A plain cursor on the way there: it turns as it lands, not with its name across the tip.
    if (file === FOOTER) expect(Math.max(...moves.slice(0, 8))).toBe(0);
  }
});

test(`resting cursors and labels keep their spot as others come and go (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await byHand(tab.page);
  for (const session of ["s1", "s2"]) await send(tab, "PreToolUse", { session });
  await step(tab.page, 60);
  /** The frame before an event, then every frame after it. */
  const after = async (name: string, call: Call, count: number) => {
    const before = await step(tab.page, 0);
    await send(tab, name, call);
    return [...before, ...(await step(tab.page, count))];
  };
  const joined = await after("PreToolUse", { session: "s3" }, 60);
  for (const id of ["s1", "s2"]) expect(longestStep(joined, id), id).toBeLessThan(3);
  const left = await after("SessionEnd", { session: "s1" }, 60);
  for (const id of ["s2", "s3"]) expect(longestStep(left, id), id).toBeLessThan(3);

  for (const session of ["s2", "s3"]) await send(tab, "PreToolUse", { session, file: CSS });
  await step(tab.page, 60);
  expect(longestStep(await after("SessionEnd", { session: "s2" }, 30), "s3")).toBe(0);
});

test(`an edit during a long read flight still lands in time (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, { viewport: { width: 1920, height: 500 } });
  await tab.page.addStyleTag({ content: ".step:first-child{position:fixed;left:0;top:0;width:60px;height:40px;overflow:hidden}" });
  await byHand(tab.page);
  await send(tab, "PreToolUse", { tool: "Read" });
  await step(tab.page, 60);
  await send(tab, "PreToolUse", { tool: "Read", file: CSS });
  const start = await step(tab.page, 1);
  await send(tab, "PreToolUse", { file: CSS });
  const rest = await step(tab.page, 60);
  expect(flying(rest)).toBeLessThanOrEqual(32);
  const moves = pairs([...start, ...rest]).map(([a, b]) => Math.hypot(b.s1.x - a.s1.x, b.s1.y - a.s1.y));
  // Nothing faster than the flight was already going.
  expect(Math.max(...moves)).toBeLessThan(moves[0] * 1.6);
});

test(`no arrival before the frame shows, also after a change of place (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  const style = await tab.page.addStyleTag({ content: "main{opacity:0}" });
  await byHand(tab.page);
  await send(tab, "PreToolUse");
  await step(tab.page, 60);
  await expect.poll(() => tab.arrivals.map(({ seq }) => seq)).toEqual([1]);
  await style.evaluate((node) => (node as Element).remove());
  await send(tab, "PreToolUse");
  await tab.page.waitForTimeout(100);
  expect(tab.arrivals.map(({ seq }) => seq)).toEqual([1]);
  await step(tab.page, 60);
  await expect.poll(() => tab.arrivals.map(({ seq }) => seq)).toEqual([1, 2]);
});

for (const hiding of [".step{visibility:hidden}", ".step{opacity:0}", "main{opacity:0}", "main{content-visibility:hidden}", ".step{content-visibility:hidden}"]) {
  test(`no frame on what cannot be seen: ${hiding} (${combo})`, async ({ browser }) => {
    const tab = await openTab(browser);
    await show(tab.page, ".step");
    const style = await tab.page.addStyleTag({ content: hiding });
    await hook("PreToolUse");
    await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
    await expect(tab.page.locator('[data-part="frame"]:visible')).toHaveCount(0);
    // Fading in.
    await style.evaluate((node) => (node as Element).remove());
    await show(tab.page, ".step");
    await expect(frame(tab.page)).toBeVisible();
    await expect(copies(tab.page)).toHaveCount(3);
  });
}

test(`a hidden copy is not chosen over a visible one (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await tab.page.addStyleTag({ content: ".step:first-child{visibility:hidden}" });
  await hook("PreToolUse");
  await landed(tab.page);
  await expect.poll(() => offset(tab.page, ".step:nth-child(2)")).toBeLessThanOrEqual(2);
  await expect(copies(tab.page)).toHaveCount(2);
});

test(`behind a modal dialog nothing is framed, inside it is (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".card");
  await hook("PreToolUse", { file: CARD });
  await expect(frame(tab.page)).toBeVisible();
  await tab.page.evaluate(() => {
    const dialog = document.createElement("dialog");
    document.body.append(dialog);
    dialog.showModal();
  });
  await expect(tab.page.locator('[data-part="frame"]:visible')).toHaveCount(0);
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
  await tab.page.evaluate(() => document.querySelector("dialog")!.remove());
  await expect(frame(tab.page)).toBeVisible();

  // The app's own, which is a portal with aria-modal.
  await tab.page.locator(".card button").nth(1).click();
  await expect(tab.page.locator(".modal")).toBeVisible();
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
  await hook("PreToolUse", { file: "src/components/Modal.jsx", session: "s2" });
  await expect(frame(tab.page, "s2")).toBeVisible();
  await expect(frame(tab.page)).toHaveCount(0);
});

test(`a hot update of another file does not keep an edit frame (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  const id = await hook("PreToolUse");
  await hook("PostToolUse", { id });
  await landed(tab.page);
  await tab.page.waitForTimeout(1200);
  await edit(tab, "src/styles.css", (text) => `${text}\n.unused{}\n`, async () => {
    await expect(frame(tab.page)).toHaveCount(0, { timeout: 1500 });
  });
});

test(`on a narrow screen waiting and stacked agents take less room (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser, { viewport: { width: 375, height: 667 } });
  await show(tab.page, ".step");
  for (const session of ["s1", "s2", "s3"]) await hook("PreToolUse", { session });
  for (const agent of ["s1", "s2", "s3"]) await landed(tab.page, agent);
  const tags = () => tab.page.locator('[data-part="cursor"] .tag').evaluateAll((list) => list.map((tag) => tag.getBoundingClientRect().toJSON() as DOMRect));
  await tab.page.waitForTimeout(400);
  expect(new Set((await tags()).map(({ y }) => Math.round(y))).size).toBe(1);
  for (const session of ["s1", "s2", "s3"]) await hook("PreToolUse", { session, file: CSS });
  for (const agent of ["s1", "s2", "s3"]) await expect(cursor(tab.page, agent)).toHaveAttribute("data-place", "side");
  for (const { left } of await tags()) expect(left).toBeGreaterThan(375 - 72);
  await expect(cursor(tab.page).locator(".tag")).toContainText("Ada");
  expect((await clashes(tab.page)).bad).toEqual([]);
});

/** A layer of the app over the page, as a drawer or dialog without `aria-modal` leaves it. */
const cover = (page: Page, style = "inset:0") =>
  page.evaluate((style) => {
    const made = document.createElement("div");
    made.id = "cover";
    made.style.cssText = `position:fixed;z-index:999;background:#fff;${style}`;
    document.body.append(made);
  }, style);
const uncover = (page: Page) => page.evaluate(() => document.querySelector("#cover")!.remove());
const frames = (page: Page) => page.locator('[data-part="frame"]:visible');

for (const extra of ["", ".step{display:contents}"]) {
  test(`a cover without aria-modal takes the frames away until it goes ${extra} (${combo})`, async ({ browser }) => {
    const tab = await openTab(browser);
    await tab.page.addStyleTag({ content: extra || "x{}" });
    await show(tab.page, extra ? ".step strong" : ".step");
    await hook("PreToolUse");
    await expect(frame(tab.page)).toBeVisible();
    await cover(tab.page);
    await expect(frames(tab.page)).toHaveCount(0);
    await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
    await uncover(tab.page);
    await expect(frame(tab.page)).toBeVisible();
    await expect(copies(tab.page)).toHaveCount(3);

    // Already there when the event arrives.
    await cover(tab.page);
    await hook("PreToolUse", { session: "s2" });
    await expect(cursor(tab.page, "s2")).toHaveAttribute("data-place", "side");
    await expect.poll(() => tab.arrivals.filter(({ id }) => id === "s2").length).toBe(1);
    await expect(frames(tab.page)).toHaveCount(0);
  });
}

test(`a drawer over one copy leaves the frame to another (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".card");
  const box = (await tab.page.locator(".card").first().boundingBox())!;
  await cover(tab.page, `left:0;top:0;width:${box.x + box.width + 4}px;height:100%`);
  await hook("PreToolUse", { file: CARD });
  await landed(tab.page);
  await expect.poll(() => offset(tab.page, ".card:nth-child(2)")).toBeLessThanOrEqual(2);
  await expect(copies(tab.page)).toHaveCount(2);
});

test(`content that cannot be hit keeps its frame (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  // Painted over something that can be hit, which a click would reach instead.
  await cover(tab.page);
  await tab.page.addStyleTag({ content: ".step{position:relative;z-index:1000;pointer-events:none}" });
  await hook("PreToolUse");
  await expect(frame(tab.page)).toBeVisible();
  await tab.page.waitForTimeout(300);
  await expect(frame(tab.page)).toBeVisible();
});

test(`points that fall through a gap to what is around are not a cover (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  // Only a strip at the left can be hit, so every point tried reaches the list around.
  await tab.page.addStyleTag({ content: ".step{clip-path:inset(0 95% 0 0)}" });
  await hook("PreToolUse");
  await expect(frame(tab.page)).toBeVisible();
  await tab.page.waitForTimeout(300);
  await expect(frame(tab.page)).toBeVisible();
});

test(`a modal that turns off pointer events on the body is still a cover (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await hook("PreToolUse");
  await expect(frame(tab.page)).toBeVisible();
  // As modal libraries do: the whole app inherits it, and only their own layer is hit.
  await tab.page.addStyleTag({ content: "body{pointer-events:none}" });
  await tab.page.waitForTimeout(300);
  await expect(frame(tab.page)).toBeVisible();
  await expect(copies(tab.page)).toHaveCount(3);
  await cover(tab.page, "inset:0;pointer-events:auto");
  await expect(frames(tab.page)).toHaveCount(0);
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
  await uncover(tab.page);
  await expect(frame(tab.page)).toBeVisible();
  await expect(copies(tab.page)).toHaveCount(3);
});

test(`a cover inside the same shadow root counts (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await tab.page.evaluate(() => {
    const step = document.querySelector<HTMLElement>(".step")!;
    const host = document.createElement("div");
    host.id = "shadow";
    step.before(host);
    host.attachShadow({ mode: "open" }).append(step);
  });
  await hook("PreToolUse");
  await expect(frame(tab.page)).toBeVisible();
  await tab.page.evaluate(() => {
    const made = document.createElement("div");
    made.style.cssText = "position:fixed;inset:0;background:#fff";
    document.querySelector("#shadow")!.shadowRoot!.append(made);
  });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
  await expect(frame(tab.page)).toHaveCount(0);
});

for (const width of [1280, 375]) {
  test(`every file of the example app is framed at ${width} px (${combo})`, async ({ browser }) => {
    const tab = await openTab(browser, { viewport: { width, height: 720 } });
    await show(tab.page, "#visit");
    const files: string[] = await tab.page.evaluate(async (url) => (await import(url)).listRenderedFiles(), CLIENT_URL);
    expect(files.length).toBeGreaterThan(10);
    const bare: string[] = [];
    for (const file of files) {
      await tab.page.evaluate(
        async ([url, file]) => (await import(url)).resolveFile(file)[0][0].scrollIntoView({ block: "center", behavior: "instant" }),
        [CLIENT_URL, file],
      );
      await hook("PreToolUse", { file, tool: "Read" });
      await expect(cursor(tab.page).locator(".file")).toHaveText(file.split("/").at(-1)!);
      await frame(tab.page).waitFor({ timeout: 1500 }).catch(() => bare.push(file));
    }
    expect(bare).toEqual([]);
  });
}

test(`a change of target in mid-flight does not snap the arrow or the name (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await byHand(tab.page);
  await send(tab, "PreToolUse");
  await step(tab.page, 60);
  await send(tab, "PreToolUse", { file: FOOTER });
  const before = await step(tab.page, 17);
  await tab.page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  const samples = [...before, ...(await step(tab.page, 40))];
  expect(samples.at(-1)!.s1.place).toBe("component");
  expect(Math.max(...pairs(samples).map(([a, b]) => Math.abs(b.s1.turn - a.s1.turn)))).toBeLessThan(0.6);
  expect(Math.max(...pairs(samples).map(([a, b]) => Math.hypot(b.s1.tag[0] - a.s1.tag[0], b.s1.tag[1] - a.s1.tag[1])))).toBeLessThan(20);
});

test(`content that will fade in keeps its edge arrow (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await tab.page.addStyleTag({ content: "footer{opacity:0} main > section:last-of-type{content-visibility:auto}" });
  await hook("PreToolUse", { file: FOOTER });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "edge");
});

test(`hundreds of hidden copies are not looked at on every frame (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  const more = 'products.push(...Array.from({ length: 996 }, (_, i) => ({ ...products[0], id: `x${i}` })));';
  await edit(tab, "src/data/products.js", (text) => `${text}${more}\n`, async () => {
    // The 1000 products, and the three classes, which are cards too.
    await expect(tab.page.locator(".card")).toHaveCount(1003, { timeout: 20_000 });
    await tab.page.addStyleTag({ content: ".card{visibility:hidden}" });
    for (const session of ["s1", "s2"]) await hook("PreToolUse", { session, file: CARD });
    await tab.page.waitForTimeout(800);
    const checks = await tab.page.evaluate(async () => {
      let count = 0;
      const real = Element.prototype.checkVisibility;
      Element.prototype.checkVisibility = function (options) {
        count++;
        return real.call(this, options);
      };
      await new Promise((resolve) => setTimeout(resolve, 1000));
      Element.prototype.checkVisibility = real;
      return count;
    });
    // Two looks a second at them all, shared by both agents, and the chosen one of each per frame.
    expect(checks).toBeLessThan(4000);
  });
});

test(`a hot update of its own file keeps an edit frame (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  const id = await hook("PreToolUse");
  await hook("PostToolUse", { id });
  await landed(tab.page);
  await tab.page.waitForTimeout(1500);
  await edit(tab, STEP, (text) => `${text}// kept\n`, async () => {
    await tab.page.waitForTimeout(1200);
    await expect(frame(tab.page)).toBeVisible();
  });
});

for (const width of [375, 1100, 1280]) {
  test(`no name leaves the window in flights next to the right and bottom edges, ${width} px wide (${combo})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 720 } });
    const page = await context.newPage();
    const outside = await watchNames(page);
    await page.goto(app.url);
    await expect(page.locator("#visit")).toBeVisible();
    // Components of the app, put against the edges.
    await page.addStyleTag({
      content: `.card{position:fixed!important;right:0;bottom:0;width:200px;height:90px;overflow:hidden}
        .step{position:fixed!important;right:0;top:200px;width:150px;height:60px;overflow:hidden}
        footer{position:fixed!important;left:0;bottom:0;width:120px;height:30px;overflow:hidden}`,
    });
    // Only one card shows: the others, piled on it, would cover it.
    await page.locator(".card").evaluateAll((cards) => cards.slice(1).forEach((card) => ((card as HTMLElement).style.visibility = "hidden")));
    // The frame in the corner itself, where its file name has the least room.
    await hook("PreToolUse", { file: CARD });
    await expect(frame(page)).toBeVisible();
    const corner = (await frame(page).boundingBox())!;
    const size = await page.evaluate(() => ({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight }));
    expect(Math.abs(corner.x + corner.width - size.w)).toBeLessThanOrEqual(2);
    expect(Math.abs(corner.y + corner.height - size.h)).toBeLessThanOrEqual(2);
    for (const file of [STEP, CARD, FOOTER, STEP, CSS, CARD, LOGO, STEP]) {
      await hook("PreToolUse", { file });
      await page.waitForTimeout(350);
    }
    await hook("PreToolUse", { file: CARD, session: "s2" });
    await page.waitForTimeout(700);
    await hook("Stop");
    await hook("Stop", { session: "s2" });
    await page.waitForTimeout(500);
    expect(await outside()).toEqual([]);
  });
}
