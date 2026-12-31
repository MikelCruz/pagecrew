import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentView, HookEvent } from "../shared/types";
import { createCrew } from "./crew";
import { buildDemo, createDemo } from "./demo";

const FILES = ["/app/A.jsx", "/app/B.jsx", "/app/C.jsx", "/app/D.jsx", "/app/E.jsx"];
const NO_PAGE = "Open your app in the browser first.";

const agentsOf = (steps: ReturnType<typeof buildDemo>) => new Set(steps.map(({ event }) => event.agentId));
const timeline = (files: string[]) => buildDemo(files).map(({ at, event: { kind, agentId, tool, file } }) => ({ at, kind, agentId, tool, file }));

describe("buildDemo", () => {
  it("has nothing to show without files", () => {
    expect(buildDemo([])).toEqual([]);
  });

  it.each([1, 2, 3, 5])("tours %i files with three demo agents that read, edit and leave", (count) => {
    const steps = buildDemo(FILES.slice(0, count));

    expect(agentsOf(steps).size).toBe(3);
    expect(steps.every(({ event }) => event.agentType === "demo")).toBe(true);
    const times = steps.map(({ at }) => at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.at(-1)).toBeGreaterThanOrEqual(8_000);
    expect(times.at(-1)).toBeLessThanOrEqual(12_000);

    for (const agent of agentsOf(steps)) {
      const own = steps.filter(({ event }) => event.agentId === agent);
      expect(new Set(own.map(({ event }) => event.tool).filter(Boolean))).toEqual(new Set(["Read", "Edit"]));
      expect(own.at(-1)!.event.kind).toBe("agent-stop");
      expect(own.filter(({ event }) => event.kind === "agent-stop")).toHaveLength(1);
    }
  });

  it("closes every call, leaving an edit active for about a second", () => {
    const steps = buildDemo(FILES);
    const pres = steps.filter(({ event }) => event.kind === "pre");

    expect(new Set(pres.map(({ event }) => event.toolUseId)).size).toBe(pres.length);
    for (const pre of pres) {
      const post = steps.find(({ event }) => event.kind === "post" && event.toolUseId === pre.event.toolUseId)!;
      expect(post.event.agentId).toBe(pre.event.agentId);
      if (pre.event.tool === "Edit") expect(post.at - pre.at).toBeGreaterThanOrEqual(1_500);
    }
  });

  it.each([3, 4, 5])("never has two agents on one of %i files", (count) => {
    const on = new Map<string, string>();
    for (const { event } of buildDemo(FILES.slice(0, count))) {
      if (event.kind === "agent-stop") on.delete(event.agentId!);
      else if (event.kind === "pre") on.set(event.agentId!, event.file!);
      expect(new Set(on.values()).size).toBe(on.size);
    }
  });

  it("visits the best files first and repeats itself, with new call ids", () => {
    expect(timeline(FILES).filter(({ kind }) => kind === "pre").slice(0, 3).map(({ file }) => file)).toEqual(FILES.slice(0, 3));
    expect(timeline(FILES)).toEqual(timeline(FILES));
    expect(buildDemo(FILES)[0].event.toolUseId).not.toBe(buildDemo(FILES)[0].event.toolUseId);
  });
});

describe("createDemo", () => {
  const root = resolve("/app");
  let applied: HookEvent[];
  let asked: number;
  let states: AgentView[][];

  const toAbsolute = (file: string) => (file.startsWith("..") || file.startsWith("/") ? null : `${root}/${file}`);

  function setup() {
    const crew = createCrew({ now: Date.now, toRelative: (file) => file, onChange: (agents) => void states.push(agents) });
    return createDemo({
      ask: () => void asked++,
      apply: (event) => {
        applied.push(event);
        crew.apply(event);
      },
      toAbsolute,
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    applied = [];
    asked = 0;
    states = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("answers as soon as the tour starts, and runs it", async () => {
    const demo = setup();
    const answer = demo.start();
    demo.files(["A.jsx", "B.jsx", "C.jsx"]);

    expect(await answer).toMatchObject({ ok: true });
    expect(asked).toBe(1);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(Math.max(...states.map((agents) => agents.length))).toBe(3);
    expect(states.at(-1)).toEqual([]);
  });

  it("shows three agents again, with the same names", async () => {
    const demo = setup();
    const names: string[][] = [];
    for (let run = 0; run < 2; run++) {
      states = [];
      const answer = demo.start();
      demo.files(["A.jsx"]);
      expect(await answer).toMatchObject({ ok: true });
      await vi.advanceTimersByTimeAsync(12_000);
      names.push([...new Set(states.flat().map(({ name }) => name))].sort());
    }

    expect(names[0]).toHaveLength(3);
    expect(names[1]).toEqual(names[0]);
  });

  it("gives up after 3 s if no page answers, and can start again", async () => {
    const demo = setup();
    const answer = demo.start();
    await vi.advanceTimersByTimeAsync(3_000);

    expect(await answer).toEqual({ ok: false, message: NO_PAGE });
    const next = demo.start();
    demo.files(["A.jsx"]);
    expect(await next).toMatchObject({ ok: true });
  });

  it("waits for a tab with components before saying there are none", async () => {
    const demo = setup();
    const empty = demo.start();
    demo.files([]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await empty).toEqual({ ok: false, message: "No React components found on the open page." });

    const later = demo.start();
    demo.files([]);
    demo.files(["A.jsx"]);
    expect(await later).toMatchObject({ ok: true });
  });

  it("refuses a second demo while the first waits or runs", async () => {
    const demo = setup();
    const first = demo.start();
    const refused = { ok: false, message: "A demo is already running." };

    expect(await demo.start()).toEqual(refused);
    demo.files(["A.jsx"]);
    await first;
    expect(await demo.start()).toEqual(refused);
    expect(asked).toBe(1);
  });

  it("applies nothing more once stopped", async () => {
    const demo = setup();
    const answer = demo.start();
    demo.files(["A.jsx"]);
    await answer;
    await vi.advanceTimersByTimeAsync(1_000);
    const before = applied.length;
    demo.stop();
    await vi.advanceTimersByTimeAsync(12_000);

    expect(applied).toHaveLength(before);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("answers if stopped while waiting for the page", async () => {
    const demo = setup();
    const answer = demo.start();
    demo.stop();

    expect(await answer).toMatchObject({ ok: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["nothing", undefined],
    ["a string", "A.jsx"],
    ["other values", [1, {}]],
    ["too many", Array.from({ length: 51 }, (_, i) => `${i}.jsx`)],
    ["a way out", ["../../x"]],
    ["an absolute path", ["/etc/passwd"]],
  ])("applies nothing for a list with %s", async (_name, list) => {
    const demo = setup();
    const answer = demo.start();
    demo.files(list);
    await vi.advanceTimersByTimeAsync(15_000);

    expect(await answer).toMatchObject({ ok: false });
    expect(applied).toEqual([]);
  });

  it("ignores a list nobody asked for", async () => {
    const demo = setup();
    demo.files(["A.jsx"]);
    await vi.advanceTimersByTimeAsync(15_000);

    expect(applied).toEqual([]);
  });
});
