import { randomUUID } from "node:crypto";
import { isAbsolute, resolve } from "node:path";
import { DEMO_FILES_LIMIT, DEMO_SESSION } from "../shared/demo";
import type { HookEvent, Tool } from "../shared/types";
import { isInside, realish } from "./filter";

/** Longer than this is no path, and takes long to resolve. */
const MAX_PATH = 4_096;
/** How long the page has to say what it shows. */
const ASK_MS = 3_000;
/** Between one agent coming in and the next. */
const STAGGER_MS = 700;
/** When a call ends and when the next starts: room for the flight and a look at the frame. */
type DemoTool = Exclude<Tool, "Write">;
const PACE = {
  Read: { post: 400, next: 1_800 },
  Edit: { post: 1_600, next: 2_200 },
};
const PLANS: DemoTool[][] = [
  ["Read", "Edit", "Read", "Edit"],
  ["Edit", "Read", "Edit", "Read"],
  ["Read", "Edit", "Edit", "Read"],
];

export interface DemoStep {
  at: number;
  event: HookEvent;
}

/**
 * Three agents reading and editing `files`, given best first. The same list gives the same
 * order and times; the call ids are new each time, as the crew forgets no finished call.
 */
export function buildDemo(files: string[]): DemoStep[] {
  if (files.length === 0) return [];
  const run = randomUUID();
  const base = (agent: number) =>
    ({ v: 1, sessionId: DEMO_SESSION, cwd: "", agentId: `demo-${agent + 1}`, agentType: "demo" }) as const;

  const calls = PLANS.flatMap((plan, agent) => {
    let at = agent * STAGGER_MS;
    return plan.map((tool) => {
      const call = { at, agent, tool };
      at += PACE[tool].next;
      return call;
    });
  }).sort((a, b) => a.at - b.at || a.agent - b.agent);

  const uses = files.map(() => 0);
  /** The file of each agent that is in. */
  const on = new Map<number, number>();
  /** The least visited file that no other agent is on, moving if there is where to. */
  function pick(agent: number): number {
    const all = files.map((_, index) => index);
    const others = new Set([...on].filter(([other]) => other !== agent).map(([, index]) => index));
    const free = all.filter((index) => !others.has(index));
    const fresh = free.filter((index) => index !== on.get(agent));
    const from = fresh.length ? fresh : free.length ? free : all;
    return from.reduce((best, index) => (uses[index] < uses[best] ? index : best));
  }

  const steps: DemoStep[] = [];
  const leaves = PLANS.map((plan, agent) => agent * STAGGER_MS + plan.reduce((sum, tool) => sum + PACE[tool].next, 0));
  calls.forEach(({ at, agent, tool }, number) => {
    // Those that have left no longer take up a file.
    for (const other of on.keys()) if (leaves[other] <= at) on.delete(other);
    const index = pick(agent);
    on.set(agent, index);
    uses[index]++;
    const call = { ...base(agent), tool, file: files[index], toolUseId: `${run}-${number}` };
    steps.push({ at, event: { ...call, kind: "pre" } }, { at: at + PACE[tool].post, event: { ...call, kind: "post" } });
  });
  leaves.forEach((at, agent) => steps.push({ at, event: { ...base(agent), kind: "agent-stop" } }));

  return steps.sort((a, b) => a.at - b.at);
}

/** The file that a page names by its path from the root, or null if it is not one of the app. */
export function appFile(root: string, file: string): string | null {
  if (isAbsolute(file)) return null;
  const path = realish(resolve(root, file));
  return path !== root && isInside(root, path) ? path : null;
}

interface Answer {
  ok: boolean;
  message: string;
}

const STARTED: Answer = { ok: true, message: "Three demo agents are touring your page." };
const RUNNING: Answer = { ok: false, message: "A demo is already running." };
const NO_PAGE: Answer = { ok: false, message: "Open your app in the browser first." };
const NOTHING: Answer = { ok: false, message: "No React components found on the open page." };
const CLOSED: Answer = { ok: false, message: "The dev server closed." };

/** The demo of one server: asks the page what it shows, then feeds the crew on time. */
export function createDemo(opts: {
  ask(): void;
  apply(event: HookEvent): void;
  /** Null for a path that the page has no business naming. */
  toAbsolute(file: string): string | null;
}) {
  let running = false;
  let closed = false;
  let timers: NodeJS.Timeout[] = [];
  let waiting: { answer(value: Answer): void; empty: boolean } | undefined;

  const later = (ms: number, run: () => void) => void timers.push(setTimeout(run, ms).unref());

  function settle(value: Answer): void {
    const { answer } = waiting!;
    waiting = undefined;
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    running = value.ok;
    answer(value);
  }

  function start(): Promise<Answer> {
    if (closed) return Promise.resolve(CLOSED);
    if (running) return Promise.resolve(RUNNING);
    running = true;
    return new Promise((answer) => {
      waiting = { answer, empty: false };
      later(ASK_MS, () => settle(waiting!.empty ? NOTHING : NO_PAGE));
      opts.ask();
    });
  }

  /** What a page answered. Anything can write it. */
  function files(list: unknown): void {
    if (!waiting || !Array.isArray(list) || list.length > DEMO_FILES_LIMIT) return;
    if (!list.every((file) => typeof file === "string" && file.length <= MAX_PATH)) return;
    const known = list.map(opts.toAbsolute).filter((file) => file !== null);
    // Another tab may still have something to show.
    if (known.length === 0) return void (waiting.empty = true);

    settle(STARTED);
    const steps = buildDemo(known);
    for (const { at, event } of steps) later(at, () => opts.apply(event));
    later(steps[steps.length - 1].at, () => {
      running = false;
      timers = [];
    });
  }

  /** For good: the server is closing. */
  function stop(): void {
    closed = true;
    if (waiting) settle(CLOSED);
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    running = false;
  }

  return { start, files, stop };
}
