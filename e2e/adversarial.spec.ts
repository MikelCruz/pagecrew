import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { type AdversarialCase, adversarialCases } from "./cases/adversarial";
import { requireCombo } from "./combo";
import { CLIENT_URL, combo, compare, hasMarker, provenance, resultsFile, type Server, warmUp, withHotEdit } from "./harness";

const PAGE = "adversarial/index.html";
const SHAPES = "adversarial/shapes/index.html";
const FUNCTIONS = "adversarial/functions/index.html";
const PROOF = "adversarial/proof/index.html";
const DECISIONS = "adversarial/decisions/index.html";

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

test(`hard shapes get no wrong frame beyond the known open ones (${combo})`, async ({ page }) => {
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

  await warmUp(page, server, [SHAPES]);
  await expect(page.locator("#gains > p")).toBeVisible();
  await judge("shapes");
  await page.locator("#swap").click();
  await expect(page.locator("#shapes")).toHaveAttribute("data-swapped", "true");
  await judge("swapped");
  await page.locator("#burst").click();
  await expect(page.locator("#late > p")).toBeVisible();
  await judge("burst");
  const milliseconds = await page.evaluate(async (clientUrl) => {
    const { resolveFile } = await import(clientUrl);
    resolveFile("adversarial/shapes/plainFile.jsx");
    const start = performance.now();
    resolveFile("adversarial/shapes/plainFile.jsx");
    return performance.now() - start;
  }, CLIENT_URL);
  console.log(`resolveFile with over 10,000 elements: ${milliseconds.toFixed(1)} ms`);

  await warmUp(page, server, [DECISIONS]);
  await expect(page.locator("#lazy > b")).toBeVisible();
  await expect(page.locator("#effect > p")).toBeVisible();
  await judge("given");
  await page.locator("#update").click();
  await expect(page.locator("#decisions")).toHaveAttribute("data-updates", "1");
  await judge("updated");
  const { listed, resolved } = await page.evaluate(
    async ({ files, clientUrl }) => {
      const { listRenderedFiles, resolveFile } = await import(clientUrl);
      const listed: string[] = listRenderedFiles();
      return { listed: files.filter((file) => listed.includes(file)), resolved: files.filter((file) => resolveFile(file).length > 0) };
    },
    { files: adversarialCases.filter(({ state }) => state === "updated").map(({ file }) => file), clientUrl: CLIENT_URL },
  );
  expect(listed).toEqual(resolved);
  expect(listed).not.toHaveLength(0);

  await warmUp(page, server, [FUNCTIONS]);
  await expect(page.locator("#functions")).toBeVisible();
  await judge("functions");

  for (const [state, query] of [["proof", ""], ["proofClose", "?close"]] as const) {
    await warmUp(page, server, [PROOF + query]);
    await expect(page.locator("#proof")).toBeVisible();
    await judge(state);
  }
  const files: string[] = await page.evaluate(async (clientUrl) => (await import(clientUrl)).listRenderedFiles(), CLIENT_URL);
  const ofPage = files.filter((file) => file.includes("splitPage"));

  const count = (outcome: string) => verdicts.filter((verdict) => verdict.outcome === outcome).length;
  const summary = {
    hit: count("hit"),
    missing: count("missing"),
    wrong: count("wrong"),
    incomplete: verdicts.filter((verdict) => verdict.incomplete).length,
  };
  save({ ...provenance(combo, root), summary, messages, cases: verdicts });

  expect(verdicts).toHaveLength(adversarialCases.length);
  expect(ofPage).toEqual(["adversarial/proof/splitPage.jsx"]);
  expect(messages).toEqual([]);
  const names = (list: AdversarialCase[]) => list.map(({ name }) => name);
  expect(names(verdicts.filter(({ outcome }) => outcome === "wrong"))).toEqual(names(verdicts.filter(({ open }) => open)));
});

test(`roots are found when they appear and dropped when they leave (${combo})`, async ({ page }) => {
  await warmUp(page, server, [PAGE]);
  const { counts, scans, milliseconds, nodes } = await page.evaluate(async (clientUrl) => {
    const { listRenderedFiles, resolveFile } = await import(clientUrl);
    const { hydrate, mount } = await import(`${location.origin}/adversarial/mountLate.jsx`);
    const mounted = document.getElementById("late-mounted")!;
    const hydrated = document.getElementById("late-hydrated")!;
    const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
    const counts: number[] = [];
    const count = () => counts.push(resolveFile("adversarial/Late.jsx").length);

    count();
    const root = mount(mounted); // Its container was already on the page.
    await settle();
    count();
    hydrate(hydrated); // Adds no node.
    await settle();
    count();

    let scans = 0;
    const original = document.querySelectorAll;
    document.querySelectorAll = ((selector: string) => {
      scans += 1;
      return original.call(document, selector);
    }) as typeof document.querySelectorAll;
    const start = performance.now();
    listRenderedFiles();
    const milliseconds = performance.now() - start;
    count();
    document.querySelectorAll = original;

    root.unmount();
    await settle();
    count();
    hydrated.remove();
    count();
    return { counts, scans, milliseconds, nodes: document.querySelectorAll("*").length };
  }, CLIENT_URL);

  console.log(`listRenderedFiles: ${milliseconds.toFixed(1)} ms, ${nodes} nodes`);
  expect(counts).toEqual([0, 1, 2, 2, 1, 0]);
  expect(scans).toBe(0);
});

test(`a file can gain and lose a keyed spread in a hot update (${combo})`, async ({ page }) => {
  await warmUp(page, server, [SHAPES]);
  await expect(page.locator("#gains > p")).toBeVisible();
  const file = "adversarial/shapes/Gains.jsx";
  const right = async () => (await compare(page, file, [["#gains > p"]])).right;

  expect(await right()).toBe(1);
  const edit = {
    from: '<p key="gains" {...rest}>Key first',
    to: '<p {...rest} key="gains">Key last',
    shows: { selector: "#gains > p", text: "Key last" },
  };
  expect(await withHotEdit(page, root, file, edit, right)).toBe(1);
  // It has gone back to the first version, still without a full reload.
  await expect(page.locator("#gains > p")).toHaveText("Key first");
  expect(await hasMarker(page)).toBe(true);
  expect(await right()).toBe(1);
});

test(`a file loses its frame only while it destructures createElement (${combo})`, async ({ page }) => {
  await warmUp(page, server, [DECISIONS]);
  await expect(page.locator("#hot-hidden > ul")).toContainText("Plain");
  const file = "adversarial/decisions/hotHidden.jsx";
  const got = async () => (await compare(page, file, [["#hot-hidden > ul"]])).got;

  expect(await got()).toHaveLength(1);
  const edit = {
    from: 'const h = React.createElement;\nconst text = "Plain";',
    to: 'const { createElement: h } = React;\nconst text = "Hidden";',
    shows: { selector: "#hot-hidden > ul", text: "Hidden" },
  };
  expect(await withHotEdit(page, root, file, edit, got)).toEqual([]);
  await expect(page.locator("#hot-hidden > ul")).toContainText("Plain");
  expect(await hasMarker(page)).toBe(true);
  expect(await got()).toHaveLength(1);
});

test(`a component can be added and renamed in a hot update (${combo})`, async ({ page }) => {
  await warmUp(page, server, [FUNCTIONS]);
  const [file, part, target] = ["GetsClose.jsx", "parts.jsx", "#GetsClose > p"];
  const right = async () => (await compare(page, `adversarial/functions/${file}`, [[target]])).right;
  expect(await right()).toBe(1);

  // The component moves down and into another one, which takes its name.
  const added = {
    from: "export const Plain = ({ act }) => <p onClick={act}>Plain</p>;",
    to: "const Renamed = ({ act }) => (\n  <p onClick={act}>Renamed</p>\n);\nexport const Plain = ({ act }) => <Renamed act={act} />;",
    shows: { selector: target, text: "Renamed" },
  };
  expect(await withHotEdit(page, root, `adversarial/functions/${part}`, added, right)).toBe(1);
  await expect(page.locator(target)).toHaveText("Plain");
  expect(await hasMarker(page)).toBe(true);
  expect(await right()).toBe(1);

  // The same for one with no name.
  const anonymous = {
    from: "<p onClick={act}>Anonymous</p>",
    to: "(\n  <p onClick={act}>Moved</p>\n)",
    shows: { selector: "#ToAnonymous > p", text: "Moved" },
  };
  const nameless = async () => (await compare(page, "adversarial/functions/ToAnonymous.jsx", [["#ToAnonymous > p"]])).right;
  expect(await withHotEdit(page, root, "adversarial/functions/anonymous.jsx", anonymous, nameless)).toBe(1);
});

test(`what a component uses can change in a hot update (${combo})`, async ({ page }) => {
  await warmUp(page, server, [PROOF]);
  const proof = (file: string) => `adversarial/proof/${file}`;
  const edits = [
    { user: "Helper", file: "parts.jsx", from: "const show = (text) => <p>{text}</p>;", to: "const show = (text) => (\n  <p>Moved {text}</p>\n);", text: "Moved helped" },
    { user: "Constant", file: "parts.jsx", from: "const EMPTY = <p>empty</p>;", to: "const EMPTY = (\n  <p>Moved</p>\n);", text: "Moved" },
    { user: "ImportedHelper", file: "shared.jsx", from: "sharedRow = (text) => <p>{text}</p>;", to: "sharedRow = (text) => (\n  <p>Moved {text}</p>\n);", text: "Moved row" },
    { user: "ImportedIcons", file: "maps.jsx", from: "home: <p>home</p>", to: "home: (\n    <p>Moved</p>\n  )", text: "Moved" },
    // It stops being its work.
    { user: "Helper", file: "parts.jsx", from: 'Helped = () => show("helped");', to: 'Helped = () => useContext(Painter)("given");', text: "given", tag: "em", right: 0 },
  ];
  for (const { user, file, from, to, text, tag = "p", right = 1 } of edits) {
    const got = async (selector: string) => compare(page, proof(`${user}.jsx`), [[selector]]);
    expect((await got(`#${user} > p`)).right).toBe(1);
    const shows = { selector: `#${user} > ${tag}`, text };
    const during = await withHotEdit(page, root, proof(file), { from, to, shows }, () => got(shows.selector));
    expect({ right: during.right, other: during.other }).toEqual({ right, other: 0 });
    await expect(page.locator(`#${user} > p`)).not.toContainText("Moved");
    expect(await hasMarker(page)).toBe(true);
    expect((await got(`#${user} > p`)).right).toBe(1);
  }
});

test(`large lists take little time (${combo})`, async ({ page }) => {
  test.setTimeout(120_000);
  const shapes = [
    { shape: "RowsPlain", file: "RowsPlain", count: 3000 },
    { shape: "RowsMemo", file: "RowsMemo", count: 3000 },
    { shape: "RowsLibrary", file: "RowsLibrary", count: 3000 },
    { shape: "RowsGiven", file: "RowsGiven", count: 1 },
    { shape: "RowsGivenLibrary", file: "RowsGivenLibrary", count: 3000 },
    { shape: "RowsGivenMemo", file: "RowsGiven", count: 1 },
    { shape: "RowsHelped", file: "HelpedRow", count: 3000 },
    // Each row would need its own search of all the data, which goes past the limit.
    { shape: "RowsShared", file: "SharedRow", count: 0 },
  ];
  const measure = (file: string) =>
    page.evaluate(
      async ({ file, clientUrl }) => {
        const { resolveFile } = await import(clientUrl);
        const times: number[] = [];
        let count = 0;
        for (let turn = 0; turn < 5; turn += 1) {
          const start = performance.now();
          count = resolveFile(file).flat().length;
          times.push(performance.now() - start);
        }
        return { count, first: times[0], median: times.sort((a, b) => a - b)[2] };
      },
      { file: `adversarial/functions/${file}.jsx`, clientUrl: CLIENT_URL },
    );

  const slow: string[] = [];
  for (const { shape, file, count } of shapes) {
    await warmUp(page, server, [`${FUNCTIONS}?rows=${shape}`]);
    for (const updates of ["0", "1"]) {
      if (updates === "1") await page.locator("#update").click();
      await expect(page.locator("#rows")).toHaveAttribute("data-updates", updates);
      const result = await measure(file);
      console.log(`${shape}, ${updates} updates: ${result.count} elements, median ${result.median.toFixed(1)} ms, first ${result.first.toFixed(1)} ms`);
      if (result.count !== count || result.median >= 50) slow.push(`${shape} after ${updates} updates: ${JSON.stringify(result)}`);
    }
  }
  expect(slow).toEqual([]);
});
