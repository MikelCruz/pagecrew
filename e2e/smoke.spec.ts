import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";

const combo = process.env.COMBO ?? "v8r19";
const serve = join(import.meta.dirname, "..", ".matrix", combo, "serve.mjs");

let server: { url: string; close(): Promise<void> };
let viteVersion: string;

test.beforeAll(async () => {
  if (!existsSync(serve)) {
    throw new Error(`Missing .matrix/${combo}. Run: npm run build && node e2e/matrix.mjs ${combo}`);
  }
  const app = await import(pathToFileURL(serve).href);
  viteVersion = app.version;
  server = await app.start();
});

test.afterAll(async () => {
  await server?.close();
});

test(`example app loads cleanly (${combo})`, async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  expect(viteVersion.split(".")[0]).toBe(combo.match(/^v(\d+)/)?.[1]);

  await page.goto(server.url);
  await expect(page.locator("h1")).toBeVisible();

  // The lazy section and the portal only mount after the first paint.
  await expect(page.getByRole("heading", { name: "Visit the studio" })).toBeVisible();
  await page.getByRole("button", { name: "View details" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.waitForLoadState("networkidle");
  expect(errors).toEqual([]);
});
