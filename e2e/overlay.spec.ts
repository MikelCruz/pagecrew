// The cursors and frames, measured in the page. Events go through the real hook.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type Browser, type BrowserContextOptions, expect, type Page, test } from "@playwright/test";
import type { ViteDevServer } from "vite";
import { requireCombo } from "./combo";
import { combo, type Server, warmUp } from "./harness";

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
  errors: string[];
  warnings: string[];
}

async function openTab(browser: Browser, options: BrowserContextOptions = {}): Promise<Tab> {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const tab: Tab = { page, arrivals: [], updates: [], errors: [], warnings: [] };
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
      if (String(payload).includes('"pagecrew:state"')) ready = true;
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
    writeFileSync(path, original);
    await expect.poll(() => tab.updates.length).toBeGreaterThan(before + 1);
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

test(`a burst of reads bends the flight without stopping it (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  await tab.page.evaluate(() => {
    const track: [string, string][] = [];
    Object.assign(window, { track });
    const look = () => {
      const found = document.querySelector("[data-pagecrew]")?.shadowRoot?.querySelector<HTMLElement>('[data-part="cursor"]');
      if (found) track.push([found.dataset.place!, found.style.transform]);
      requestAnimationFrame(look);
    };
    look();
  });
  for (const file of [STEP, CSS, STEP, CSS, STEP]) await hook("PreToolUse", { file, tool: "Read" });
  await landed(tab.page);
  const track = await tab.page.evaluate(() => (window as unknown as { track: [string, string][] }).track);
  const first = track.findIndex(([place]) => place === "flying");
  const last = track.findLastIndex(([place]) => place === "flying");
  // Events come about 50 ms apart, well inside a flight.
  const still = track.slice(first + 1, last).filter(([, at], i) => at === track[first + i][1]);
  expect(still).toEqual([]);
});

test(`a change that waits goes right after the cursor lands (${combo})`, async ({ browser }) => {
  const tab = await openTab(browser);
  await show(tab.page, ".step");
  // Read first, so that the change waits for its event, and then go far away.
  await hook("PreToolUse", { tool: "Read" });
  await hook("PreToolUse", { tool: "Read", file: CSS });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
  const path = join(root, STEP);
  const original = readFileSync(path, "utf8");
  let seen = 0;
  app.server.watcher.prependOnceListener("change", () => {
    seen = performance.now();
    void hook("PreToolUse");
  });
  try {
    writeFileSync(path, `${original}// held\n`);
    await expect.poll(() => tab.updates.length, { intervals: [10] }).toBe(1);
    const arrival = tab.arrivals.find(({ seq }) => seq === 3)!;
    expect(arrival.at - seen).toBeGreaterThan(150);
    expect(tab.updates[0] - seen).toBeLessThan(680);
    expect(tab.updates[0] - arrival.at).toBeLessThan(100);
  } finally {
    writeFileSync(path, original);
  }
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
  // Every card scrolled out of its container, which is still on screen.
  await tab.page.evaluate(() => {
    const grid = document.querySelector<HTMLElement>(".grid")!;
    grid.append(Object.assign(document.createElement("div"), { style: "height:600px" }));
    grid.scrollTop = grid.scrollHeight;
  });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "side");
  await expect(frame(tab.page)).toHaveCount(0);

  await show(tab.page, "#visit");
  await tab.page.evaluate(() => document.querySelector(".step strong")!.scrollIntoView({ block: "center", behavior: "instant" }));
  await hook("PreToolUse", { file: STEP });
  await expect(cursor(tab.page)).toHaveAttribute("data-place", "component");
  expect((await frame(tab.page).boundingBox())!.height).toBeGreaterThan(20);
});
