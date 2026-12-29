import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { type Case, cases, type HotEdit, type State } from "./cases/expected";
import { requireCombo } from "./combo";
import { CLIENT_URL, combo, compare, hasMarker, provenance, resultsFile, setMarker, type Server, warmUp } from "./harness";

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

/** Edits the copy in .matrix/, runs `check`, and always puts the file back. */
async function withHotEdit<T>(page: Page, file: string, edit: HotEdit, check: () => Promise<T>): Promise<T> {
  const path = join(root, file);
  const original = readFileSync(path, "utf8");
  if (original.split(edit.from).length !== 2) throw new Error(`Hot edit of ${file} must match exactly once`);

  const target = page.locator(edit.shows.selector).filter({ hasText: edit.shows.text });
  await expect(target).toHaveCount(0);
  await setMarker(page);
  try {
    writeFileSync(path, original.replace(edit.from, () => edit.to));
    await expect(target).toHaveCount(1);
    expect(await hasMarker(page), `${file} must update without a full reload`).toBe(true);
    return await check();
  } finally {
    writeFileSync(path, original);
    // The next case must not load the edited version.
    await expect(target).toHaveCount(0);
  }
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
          const verdict = item.hot ? await withHotEdit(page, item.file, item.hot, check) : await check();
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

test(`the app renders the same HTML with and without the plugin (${combo})`, async ({ browser }) => {
  test.setTimeout(120_000);

  const render = async (plugin: boolean) => {
    const server = await start({ plugin });
    const page = await browser.newPage();
    try {
      await warmUp(page, server, [""]);
      await openState(page, server, "studio");
      return await page.evaluate(() => ({
        html: document.getElementById("root")?.innerHTML,
        active: Symbol.for("pagecrew.origin") in globalThis,
      }));
    } finally {
      await page.close();
      await server.close();
    }
  };

  const withPlugin = await render(true);
  const without = await render(false);

  expect(withPlugin.active).toBe(true);
  expect(without.active).toBe(false);
  expect(without.html).toContain("Visit the studio");
  expect(withPlugin.html).toBe(without.html);
});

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
