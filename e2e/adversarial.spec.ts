import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { type AdversarialCase, adversarialCases } from "./cases/adversarial";
import { requireCombo } from "./combo";
import { combo, compare, provenance, resultsFile, type Server, warmUp } from "./harness";

const PAGE = "adversarial/index.html";

let root: string;
let server: Server;

test.beforeAll(async () => {
  root = requireCombo(combo);
  const { start } = await import(pathToFileURL(join(root, "serve.mjs")).href);
  server = await start();
});

test.afterAll(async () => {
  await server?.close();
});

test(`hard shapes never get a wrong frame (${combo})`, async ({ page }) => {
  test.setTimeout(120_000);
  const save = resultsFile(`adversarial-${combo}.json`);
  const messages: string[] = [];
  page.on("pageerror", (error) => messages.push(error.message));
  page.on("console", (message) => {
    if (message.text().includes("[pagecrew]")) messages.push(message.text());
  });
  await warmUp(page, server, [PAGE]);

  const verdicts: (AdversarialCase & { outcome: "hit" | "missing" | "wrong"; incomplete: boolean; got: string[][] })[] = [];
  const judge = async (state: AdversarialCase["state"]) => {
    for (const item of adversarialCases.filter((candidate) => candidate.state === state)) {
      const { right, other, got } = await compare(page, item.file, item.expected);
      const complete = right === item.expected.length;
      verdicts.push({
        ...item,
        outcome: other > 0 ? "wrong" : complete ? "hit" : "missing",
        incomplete: other === 0 && right > 0 && !complete,
        got,
      });
    }
  };

  await expect(page.locator("#rows p")).toHaveCount(2);
  await expect(page.locator("#bare > b")).toBeVisible();
  await judge("full");
  await page.locator("#empty").click();
  await expect(page.locator("#rows p, #runtime-rows p")).toHaveCount(0);
  await judge("emptied");

  const count = (outcome: string) => verdicts.filter((verdict) => verdict.outcome === outcome).length;
  const summary = {
    hit: count("hit"),
    missing: count("missing"),
    wrong: count("wrong"),
    incomplete: verdicts.filter((verdict) => verdict.incomplete).length,
  };
  save({ ...provenance(combo, root), summary, messages, cases: verdicts });

  expect(verdicts).toHaveLength(adversarialCases.length);
  expect(messages).toEqual([]);
  expect(verdicts.filter((verdict) => verdict.outcome === "wrong").map(({ name, got }) => ({ name, got }))).toEqual([]);
});
