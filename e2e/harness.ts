// Shared by the specs that measure the resolver in a combo.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";
import type { HotEdit } from "./cases/expected";
import { COMBOS } from "./combo";

export interface Server {
  url: string;
  close(): Promise<void>;
}

export const combo = process.env.COMBO ?? "v8r19";
export const CLIENT_URL = "/@id/__x00__pagecrew:client";

export const setMarker = (page: Page) => page.evaluate(() => void Object.assign(window, { pagecrewMarker: true }));
export const hasMarker = (page: Page) => page.evaluate(() => "pagecrewMarker" in window);

/** Late dependency optimization reloads the page once, so visit until nothing reloads. */
export async function warmUp(page: Page, server: Server, paths: string[]): Promise<void> {
  for (const path of paths) {
    await expect(async () => {
      await page.goto(server.url + path);
      await setMarker(page);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(500);
      expect(await hasMarker(page)).toBe(true);
    }).toPass({ timeout: 60_000 });
  }
}

export interface Comparison {
  /** Returned groups that are exactly an expected one. */
  right: number;
  /** Any other returned group. */
  other: number;
  got: string[][];
}

/** Resolves a file in the page and matches its groups with the expected ones, by element identity. */
export async function compare(page: Page, file: string, expected: string[][]): Promise<Comparison> {
  return page.evaluate(
    async ({ file, expected, clientUrl }) => {
      const wanted = expected.map((group) =>
        group.map((selector) => {
          const found = document.querySelectorAll(selector);
          if (found.length !== 1) throw new Error(`Broken label: "${selector}" matches ${found.length} elements`);
          return found[0];
        }),
      );

      const { resolveFile } = await import(clientUrl);
      const got: Element[][] = resolveFile(file);

      const same = (a: Element[], b: Element[]) =>
        a.length === b.length && new Set(a).size === a.length && a.every((element) => b.includes(element));
      const left = [...wanted];
      let right = 0;
      for (const group of got) {
        const index = left.findIndex((candidate) => same(group, candidate));
        if (index === -1) continue;
        left.splice(index, 1);
        right += 1;
      }

      const describe = (element: Element) => {
        const id = element.id ? `#${element.id}` : "";
        const parent = element.parentElement;
        const inside = parent ? `${parent.tagName.toLowerCase()}${parent.id ? `#${parent.id}` : ""} > ` : "";
        return `${inside}${element.tagName.toLowerCase()}${id}`;
      };
      return { right, other: got.length - right, got: got.map((group) => group.map(describe)) };
    },
    { file, expected, clientUrl: CLIENT_URL },
  );
}

/** What was measured: code, installed build and versions. */
export function provenance(combo: string, root: string) {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8" }).trim();
  const dist = join(root, "node_modules", "pagecrew", "dist");
  const hash = createHash("sha256");
  for (const file of readdirSync(dist).sort()) hash.update(file).update("\0").update(readFileSync(join(dist, file)));
  const installed = (name: string): string =>
    JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8")).version;

  return {
    combo,
    commit: git("rev-parse", "HEAD"),
    dirty: git("status", "--porcelain") !== "",
    dist: hash.digest("hex"),
    versions: Object.fromEntries(
      ["vite", "react", "react-dom", COMBOS[combo].plugin[0]].map((name) => [name, installed(name)]),
    ),
  };
}

/** Removes the previous results at once, so a run that breaks leaves none. */
export function resultsFile(name: string): (data: object) => void {
  const dir = join(import.meta.dirname, "results");
  const path = join(dir, name);
  rmSync(path, { force: true });
  return (data) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  };
}

/** On Linux, Vite's file watcher drops a change that comes less than 50 ms after another of the same file. */
export const pauseBetweenSaves = () => new Promise((resolve) => setTimeout(resolve, 100));

/** Edits the copy in .matrix/, runs `check`, and always puts the file back. */
export async function withHotEdit<T>(page: Page, root: string, file: string, edit: HotEdit, check: () => Promise<T>): Promise<T> {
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
    await pauseBetweenSaves();
    writeFileSync(path, original);
    // The next case must not load the edited version.
    await expect(target).toHaveCount(0);
    await pauseBetweenSaves();
  }
}

/**
 * Call before the page loads: notes every name and file label of the layer that is not wholly
 * inside the window, after every frame, also those of cursors that are leaving.
 */
export async function watchNames(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const found = new Map<string, string>();
    let seen = 0;
    const look = () => {
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      for (const name of document.querySelector("[data-pagecrew]")?.shadowRoot?.querySelectorAll<HTMLElement>(".tag, .label") ?? []) {
        const { left, top, right, bottom } = name.getBoundingClientRect();
        if (right === left) continue;
        seen++;
        const out = Math.max(-left, -top, right - width, bottom - height);
        if (out <= 0.05) continue;
        const cursor = name.closest<HTMLElement>(".cursor");
        const state = cursor ? (cursor.dataset.part ? cursor.dataset.place : "leaving") : "label";
        const key = `${name.textContent} ${state}`;
        const before = found.get(key);
        if (!before || out > Number(before.split(" ")[0])) {
          found.set(key, `${out.toFixed(1)} px: box ${left.toFixed(0)},${top.toFixed(0)} to ${right.toFixed(0)},${bottom.toFixed(0)} in ${width}x${height} ${cursor?.style.transform ?? ""}`);
        }
      }
    };
    // After the callbacks of the frame, which are the ones that write.
    const each = () => {
      setTimeout(look);
      requestAnimationFrame(each);
    };
    requestAnimationFrame(each);
    Object.assign(window, { namesOutside: () => (seen > 0 ? [...found].map(([key, value]) => `${key}: ${value}`) : ["no name was seen"]) });
  });
  return () => page.evaluate(() => (window as unknown as { namesOutside(): string[] }).namesOutside());
}
