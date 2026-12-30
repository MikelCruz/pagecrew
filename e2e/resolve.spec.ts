import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { type Case, cases, type State } from "./cases/expected";
import { requireCombo } from "./combo";
import { CLIENT_URL, combo, compare, provenance, resultsFile, type Server, warmUp, withHotEdit } from "./harness";

interface Verdict {
  outcome: "hit" | "noFrame" | "wrong";
  /** What the resolver returned, only when it is not a hit. */
  got?: string[][];
}


let root: string;
let start: (options?: { plugin?: boolean }) => Promise<Server>;

test.beforeAll(async () => {
  root = requireCombo(combo);
  ({ start } = await import(pathToFileURL(join(root, "serve.mjs")).href));
});

async function openState(page: Page, server: Server, state: State): Promise<void> {
  if (state === "studio-loading") {
    // Never answered: the lazy section stays pending for as long as the page lives.
    await page.route("**/src/sections/Visit.jsx*", () => {});
    await page.goto(server.url);
    await expect(page.locator("main > p.section")).toBeVisible();
    return;
  }

  if (state === "cases" || state === "cases-open") {
    await page.goto(`${server.url}cases/index.html`);
    await expect(page.locator("#second > .banner")).toBeVisible();
    await expect(page.locator("#toggle > button")).toBeVisible();
    if (state === "cases-open") {
      await page.locator("#toggle > button").click();
      await expect(page.locator("#toggle > .panel")).toBeVisible();
    }
  } else {
    await page.goto(server.url);
    await expect(page.locator("#visit")).toBeVisible();
    if (state === "studio-modal") {
      await page.getByRole("button", { name: "View details" }).first().click();
      await expect(page.getByRole("dialog")).toBeVisible();
    }
    if (state === "studio-subscribed") {
      await page.locator("#email").fill("sample@example.com");
      await page.getByRole("button", { name: "Subscribe" }).click();
      await expect(page.locator("p.newsletter")).toBeVisible();
    }
  }
  await page.waitForLoadState("networkidle");
}

async function classify(page: Page, { file, expected }: Case): Promise<Verdict> {
  const { right, other, got } = await compare(page, file, expected);
  if (other === 0 && right === expected.length) return { outcome: "hit" };
  return { outcome: got.length === 0 ? "noFrame" : "wrong", got };
}

test(`source files resolve to their elements (${combo})`, async ({ browser }) => {
  test.setTimeout(300_000);
  const save = resultsFile(`resolve-${combo}.json`);

  expect(cases).toHaveLength(60);
  expect(new Set(cases.map(({ name }) => name)).size).toBe(60);

  const server = await start();
  const verdicts: (Pick<Case, "name" | "file" | "state" | "expected"> & Verdict)[] = [];
  const messages: string[] = [];
  try {
    const first = await browser.newPage();
    await warmUp(first, server, ["", "cases/index.html"]);
    await first.close();

    for (const item of cases) {
      await test.step(item.name, async () => {
        const page = await browser.newPage();
        page.on("pageerror", (error) => messages.push(`${item.name}: ${error.message}`));
        page.on("console", (message) => {
          if (message.text().includes("[pagecrew]")) messages.push(`${item.name}: ${message.text()}`);
        });
        try {
          await openState(page, server, item.state);
          const check = () => classify(page, item);
          const verdict = item.hot ? await withHotEdit(page, root, item.file, item.hot, check) : await check();
          const { name, file, state, expected } = item;
          verdicts.push({ name, file, state, expected, ...verdict });
        } finally {
          await page.close();
        }
      });
    }
  } finally {
    await server.close();
  }

  const count = (outcome: Verdict["outcome"], empty?: boolean) =>
    verdicts.filter((v) => v.outcome === outcome && (empty === undefined || (v.expected.length === 0) === empty)).length;
  const summary = {
    hit: count("hit"),
    noFrame: count("noFrame"),
    wrong: count("wrong"),
    hitsExpectingElements: count("hit", false),
    hitsExpectingNothing: count("hit", true),
  };
  save({ ...provenance(combo, root), summary, messages, cases: verdicts });

  expect(messages).toEqual([]);
  expect(summary.wrong).toBe(0);
  expect(summary.hit).toBeGreaterThanOrEqual(57);
});

const PAGES = [
  { name: "example app", path: "", root: "root", ready: "#visit", module: "src/App.jsx", redirected: false },
  // Keyed spreads, createElement and React warnings.
  { name: "shapes", path: "adversarial/shapes/index.html", root: "app", ready: "#gains > p", module: "adversarial/shapes/picker.jsx", redirected: true },
  // A file that hides createElement, and one full of components.
  { name: "decisions", path: "adversarial/decisions/index.html", root: "app", ready: "#effect > p", module: "adversarial/decisions/hiddenInside.jsx", redirected: false },
  { name: "functions", path: "adversarial/functions/index.html", root: "app", ready: "#functions", module: "adversarial/functions/parts.jsx", redirected: true },
  // Several createElement calls in one file.
  { name: "proof", path: "adversarial/proof/index.html", root: "app", ready: "#proof", module: "adversarial/proof/parts.jsx", redirected: true },
];

for (const { name, path, root: rootId, ready, module, redirected } of PAGES) {
  test(`HTML, console and source maps are the same with and without the plugin: ${name} (${combo})`, async ({ browser }) => {
    test.setTimeout(120_000);

    const render = async (plugin: boolean) => {
      const server = await start({ plugin });
      const page = await browser.newPage();
      try {
        await warmUp(page, server, [path]);
        const messages: string[] = [];
        page.on("pageerror", (error) => messages.push(error.message));
        // Without stack frames, which name the wrapper, or the hash of each dependency cache.
        page.on("console", (message) =>
          messages.push(`${message.type()}: ${message.text().replace(/\n\s+at .*/g, "").replace(/\?v=\w+/g, "")}`),
        );
        await page.goto(server.url + path);
        await expect(page.locator(ready)).toBeVisible();
        await page.waitForLoadState("networkidle");
        const served = await (await page.request.get(server.url + module)).text();
        const map = JSON.parse(Buffer.from(served.split("sourceMappingURL=")[1].split("base64,")[1], "base64").toString());
        return {
          html: await page.evaluate((id) => document.getElementById(id)?.innerHTML, rootId),
          active: await page.evaluate(() => Symbol.for("pagecrew.origin") in globalThis),
          messages,
          redirected: served.includes("_pagecrewIn"),
          defined: served.includes("_pagecrewDefine"),
          mappings: map.mappings as string,
        };
      } finally {
        await page.close();
        await server.close();
      }
    };

    const withPlugin = await render(true);
    const without = await render(false);

    expect([withPlugin.active, without.active]).toEqual([true, false]);
    expect([withPlugin.redirected, without.redirected]).toEqual([redirected, false]);
    expect([withPlugin.defined, without.defined]).toEqual([true, false]);
    expect(without.html?.length).toBeGreaterThan(500);
    expect(withPlugin.html).toBe(without.html);
    expect(withPlugin.messages).toEqual(without.messages);
    if (name === "shapes") expect(without.messages.join("\n")).toContain('unique "key" prop');
    expect(withPlugin.mappings.length).toBeGreaterThan(20);
    expect(withPlugin.mappings).toBe(without.mappings);
  });
}

test(`lists the files on the page and survives an unreadable tree (${combo})`, async ({ page }) => {
  test.setTimeout(120_000);
  const warnings: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("[pagecrew]")) warnings.push(message.text());
  });

  const server = await start();
  try {
    await warmUp(page, server, [""]);
    await openState(page, server, "studio");
    const { files, broken } = await page.evaluate(async (clientUrl) => {
      const { listRenderedFiles, resolveFile } = await import(clientUrl);
      const files: string[] = listRenderedFiles();
      document.body.append(Object.assign(document.createElement("div"), { __reactContainer$unknown: { stateNode: {} } }));
      return { files, broken: [resolveFile("src/App.jsx"), resolveFile("src/App.jsx"), listRenderedFiles()] };
    }, CLIENT_URL);

    expect(files).toContain("src/components/Step.jsx");
    expect(files).not.toContain("src/components/Modal.jsx");
    expect(files).not.toContain("src/data/products.js");
    expect(broken).toEqual([[], [], []]);
    expect(warnings).toHaveLength(1);
  } finally {
    await server.close();
  }
});
