import { describe, expect, it } from "vitest";
import type { AgentView, HookEvent, HookKind } from "../shared/types";
import { agentKey, createCrew, NAMES } from "./crew";

function setup() {
  let time = 1_000;
  const changes: AgentView[][] = [];
  const crew = createCrew({
    now: () => time,
    toRelative: (file) => file.replace("/app/", ""),
    onChange: (agents) => changes.push(agents),
  });
  return { crew, changes, tick: (ms: number) => void (time += ms) };
}

function event(kind: HookKind, extra: Partial<HookEvent> = {}): HookEvent {
  return { v: 1, kind, sessionId: "s1", cwd: "/app", ...extra };
}

function pre(extra: Partial<HookEvent> = {}): HookEvent {
  return event("pre", { tool: "Edit", file: "/app/src/App.tsx", ...extra });
}

const sub = (n: number | string, extra: Partial<HookEvent> = {}) =>
  pre({ agentId: `a${n}`, agentType: "Explore", ...extra });

const stop = (n: number | string) => event("agent-stop", { agentId: `a${n}` });

const names = (crew: ReturnType<typeof createCrew>) => crew.snapshot().map((a) => a.name);

describe("names", () => {
  it("offers 24 different short names", () => {
    expect(NAMES).toHaveLength(24);
    expect(new Set(NAMES).size).toBe(24);
    expect(NAMES.slice(0, 3)).toEqual(["Ada", "Linus", "Grace"]);
  });
});

describe("agentKey", () => {
  it("tells apart sessions, subagents and the main agent", () => {
    const keys = [
      agentKey({ sessionId: "s1" }),
      agentKey({ sessionId: "s2" }),
      agentKey({ sessionId: "s1", agentId: "a1" }),
      agentKey({ sessionId: "s2", agentId: "a1" }),
    ];
    expect(new Set(keys).size).toBe(4);
  });
});

describe("appearing", () => {
  it("creates the main agent on its first file", () => {
    const { crew, changes } = setup();
    const view = crew.apply(pre());
    expect(view).toEqual({
      id: agentKey({ sessionId: "s1" }),
      name: "Ada",
      type: "main",
      color: 0,
      action: "edit",
      phase: "active",
      file: "src/App.tsx",
      seq: expect.any(Number),
    });
    expect(changes).toEqual([[view]]);
    expect(crew.snapshot()).toEqual([view]);
  });

  it("maps each tool to an action", () => {
    const { crew } = setup();
    expect(crew.apply(pre({ tool: "Read" }))?.action).toBe("read");
    expect(crew.apply(pre({ tool: "Write" }))?.action).toBe("edit");
  });

  it("shows the agent type", () => {
    const { crew } = setup();
    expect(crew.apply(pre({ agentType: "Explore" }))?.type).toBe("Explore");
    expect(crew.apply(pre({ sessionId: "s2", agentId: "a1" }))?.type).toBe("agent");
    expect(crew.apply(sub(2))?.type).toBe("Explore");
    expect(crew.apply(pre({ agentId: "a2" }))?.type).toBe("Explore");
  });

  it("gives names and colors in order", () => {
    const { crew } = setup();
    const views = [1, 2, 3, 4, 5, 6, 7].map((n) => crew.apply(sub(n))!);
    expect(views.slice(0, 2).map((v) => v.name)).toEqual(["Linus", "Grace"]);
    expect(views.map((v) => v.color)).toEqual([1, 2, 3, 4, 5, 0, 1]);
  });

  it("never creates an agent without a file or a tool", () => {
    const { crew, changes } = setup();
    expect(crew.apply(pre({ file: undefined }))).toBeNull();
    expect(crew.apply(pre({ tool: undefined }))).toBeNull();
    expect(crew.apply(event("post", { toolUseId: "t1" }))).toBeNull();
    expect(crew.apply(event("fail", { toolUseId: "t2" }))).toBeNull();
    expect(crew.snapshot()).toEqual([]);
    expect(changes).toEqual([]);
  });
});

describe("event order", () => {
  it.each(["post", "fail"] as const)("marks the current tool call done on %s", (kind) => {
    const { crew, changes } = setup();
    const before = crew.apply(pre({ toolUseId: "t1" }))!;
    const after = crew.apply(event(kind, { toolUseId: "t1" }))!;
    expect(after.phase).toBe("done");
    expect(after.seq).toBeGreaterThan(before.seq);
    expect(before.phase).toBe("active");
    expect(changes).toHaveLength(2);
    expect(crew.apply(event(kind, { toolUseId: "t1" }))).toBeNull();
    expect(changes).toHaveLength(2);
  });

  it("ignores the end of a call that is not the current one", () => {
    const { crew } = setup();
    crew.apply(pre({ toolUseId: "t1" }));
    crew.apply(pre({ toolUseId: "t2" }));
    expect(crew.apply(event("post", { toolUseId: "t1" }))).toBeNull();
    expect(crew.snapshot()[0].phase).toBe("active");
  });

  it("does not match two missing ids", () => {
    const { crew } = setup();
    crew.apply(pre());
    expect(crew.apply(event("post"))).toBeNull();
    expect(crew.apply(pre())?.phase).toBe("active");
  });

  it("ignores a pre that arrives after its post", () => {
    const { crew, changes } = setup();
    expect(crew.apply(event("post", { toolUseId: "t1" }))).toBeNull();
    expect(crew.apply(pre({ toolUseId: "t1" }))).toBeNull();
    expect(crew.snapshot()).toEqual([]);
    expect(changes).toEqual([]);
  });

  it("remembers the last 500 finished calls", () => {
    const { crew } = setup();
    for (let i = 0; i <= 500; i++) crew.apply(event("post", { toolUseId: `t${i}` }));
    expect(crew.apply(pre({ toolUseId: "t1" }))).toBeNull();
    expect(crew.apply(pre({ toolUseId: "t0" }))).not.toBeNull();
  });

  it("ignores a repeated pre of the call in progress", () => {
    const { crew, changes } = setup();
    const first = crew.apply(pre({ toolUseId: "t1" }))!;
    expect(crew.apply(pre({ toolUseId: "t1" }))).toBeNull();
    expect(crew.snapshot()).toEqual([first]);
    expect(changes).toHaveLength(1);
  });

  it("follows the last of several reads", () => {
    const { crew } = setup();
    const seqs = ["a", "b", "c"].map(
      (f) => crew.apply(pre({ tool: "Read", file: `/app/${f}.ts`, toolUseId: f }))!.seq,
    );
    expect(crew.snapshot()).toMatchObject([{ file: "c.ts", seq: seqs[2] }]);
    expect(seqs[1]).toBeGreaterThan(seqs[0]);
    expect(seqs[2]).toBeGreaterThan(seqs[1]);
  });

  it("does not let callers change its state", () => {
    const { crew, changes } = setup();
    crew.apply(pre())!.name = "x";
    changes[0][0].name = "y";
    crew.snapshot()[0].name = "z";
    expect(names(crew)).toEqual(["Ada"]);
  });
});

describe("leaving", () => {
  function crowd() {
    const all = setup();
    all.crew.apply(pre());
    all.crew.apply(sub(1));
    all.crew.apply(sub(2));
    all.crew.apply(pre({ sessionId: "s2" }));
    all.changes.length = 0;
    return all;
  }

  it("removes one subagent on agent-stop", () => {
    const { crew, changes } = crowd();
    expect(crew.apply(stop(1))?.name).toBe("Linus");
    expect(names(crew)).toEqual(["Ada", "Grace", "Ada 2"]);
    expect(crew.apply(stop(1))).toBeNull();
    expect(crew.apply(event("agent-stop"))).toBeNull();
    expect(changes).toHaveLength(1);
  });

  it("removes only the main agent on session-stop", () => {
    const { crew, changes } = crowd();
    expect(crew.apply(event("session-stop"))?.name).toBe("Ada");
    expect(names(crew)).toEqual(["Linus", "Grace", "Ada 2"]);
    expect(changes).toHaveLength(1);
  });

  it("removes the whole session on session-end", () => {
    const { crew, changes } = crowd();
    expect(crew.apply(event("session-end"))).not.toBeNull();
    expect(names(crew)).toEqual(["Ada 2"]);
    expect(changes).toHaveLength(1);
    expect(crew.apply(event("session-end"))).toBeNull();
    expect(changes).toHaveLength(1);
  });

  it("removes agents after 60 s without events", () => {
    const { crew, changes, tick } = setup();
    crew.apply(pre());
    crew.apply(sub(1));
    tick(59_999);
    crew.sweep();
    expect(crew.snapshot()).toHaveLength(2);
    expect(changes).toHaveLength(2);
    tick(1);
    crew.sweep();
    crew.sweep();
    expect(crew.snapshot()).toEqual([]);
    expect(changes).toHaveLength(3);
  });

  it("counts events that change nothing as activity", () => {
    const { crew, tick } = setup();
    crew.apply(pre({ toolUseId: "t1" }));
    tick(30_000);
    expect(crew.apply(event("post", { toolUseId: "other" }))).toBeNull();
    tick(30_000);
    expect(crew.apply(pre({ file: undefined }))).toBeNull();
    tick(59_999);
    crew.sweep();
    expect(crew.snapshot()).toHaveLength(1);
  });

  it.each([
    stop(1),
    event("session-stop"),
    event("session-end"),
  ])("does not bring an agent back with its old call after $kind", (end) => {
    const { crew } = setup();
    const call = end.kind === "agent-stop" ? sub(1, { toolUseId: "t1" }) : pre({ toolUseId: "t1" });
    crew.apply(call);
    crew.apply(end);
    expect(crew.apply(call)).toBeNull();
    expect(crew.snapshot()).toEqual([]);
  });

  it.each(["post", "fail"] as const)("counts a %s of another call as activity", (kind) => {
    const { crew, tick } = setup();
    crew.apply(pre({ toolUseId: "t1" }));
    tick(30_000);
    expect(crew.apply(event(kind, { toolUseId: "other" }))).toBeNull();
    tick(59_999);
    crew.sweep();
    expect(crew.snapshot()).toHaveLength(1);
  });

  it("keeps sessions whose id starts like the ended one", () => {
    const { crew } = setup();
    crew.apply(pre());
    crew.apply(pre({ sessionId: "s10" }));
    crew.apply(sub(1, { sessionId: "s10" }));
    crew.apply(event("session-end"));
    expect(names(crew)).toEqual(["Ada 2", "Linus"]);
  });
});

describe("returning and reusing names", () => {
  it("keeps name and color, with a higher seq", () => {
    const { crew, tick } = setup();
    crew.apply(sub(0));
    const before = crew.apply(sub(1))!;
    tick(60_000);
    crew.sweep();
    crew.apply(sub(2));
    const after = crew.apply(sub(1))!;
    expect(after).toMatchObject({ name: before.name, color: before.color });
    expect(after.seq).toBeGreaterThan(before.seq);
    expect(names(crew)).toEqual(["Alan", "Grace"]);
  });

  it("starts a second series only when every name is live", () => {
    const { crew } = setup();
    const views = Array.from({ length: 26 }, (_, n) => crew.apply(sub(n))!);
    expect(views[22]).toMatchObject({ name: "Matz" });
    expect(views[23]).toMatchObject({ name: "Linus 2", color: 2 });
    expect(views[24]).toMatchObject({ name: "Grace 2", color: 3 });
  });

  it("reuses the name whose owner left longest ago, who loses it", () => {
    const { crew } = setup();
    for (let n = 0; n < 23; n++) crew.apply(sub(n));
    crew.apply(stop(2));
    crew.apply(stop(1));
    expect(crew.apply(sub("new"))).toMatchObject({ name: "Alan", color: 3 });
    expect(crew.apply(sub(2))).toMatchObject({ name: "Grace", color: 2 });
    crew.apply(stop(5));
    expect(crew.apply(sub(1))?.name).toBe(NAMES[6]);
  });

  it("reuses second series names instead of growing forever", () => {
    const { crew } = setup();
    for (let n = 0; n < 23; n++) crew.apply(sub(n));
    for (let n = 23; n < 29; n++) {
      expect(crew.apply(sub(n))?.name).toBe("Linus 2");
      crew.apply(stop(n));
    }
    expect(crew.apply(sub(28))?.name).toBe("Linus 2");
  });

  it("takes a second series name away from its departed owner", () => {
    const { crew } = setup();
    for (let n = 0; n < 23; n++) crew.apply(sub(n));
    crew.apply(sub(23));
    crew.apply(stop(23));
    expect(crew.apply(sub(24))?.name).toBe("Linus 2");
    expect(crew.apply(sub(23))?.name).toBe("Grace 2");
  });
});

describe("Ada is for main agents", () => {
  const view = (crew: ReturnType<typeof createCrew>, extra: Partial<HookEvent> = {}) => crew.apply(pre(extra))!;

  it("is the main agent's even when a subagent came first", () => {
    const { crew } = setup();
    expect(crew.apply(sub(1))?.name).toBe("Linus");
    expect(view(crew).name).toBe("Ada");
  });

  it("keeps names and colors of two sessions that take turns", () => {
    const { crew } = setup();
    for (let turn = 0; turn < 2; turn++) {
      expect(view(crew)).toMatchObject({ name: "Ada", color: 0 });
      crew.apply(event("session-stop"));
      expect(view(crew, { sessionId: "s2" })).toMatchObject({ name: "Ada 2", color: 1 });
      crew.apply(event("session-stop", { sessionId: "s2" }));
    }
  });

  it("goes to the next session once one has ended, with everything that one claimed", () => {
    const { crew } = setup();
    view(crew);
    crew.apply(sub(1));
    crew.apply(stop(1));
    crew.apply(event("session-stop"));
    crew.apply(event("session-end"));
    expect(view(crew, { sessionId: "s2" }).name).toBe("Ada");
    expect(crew.apply(sub(2, { sessionId: "s2" }))?.name).toBe("Linus");
  });

  it("is never a subagent's", () => {
    const { crew } = setup();
    const taken = Array.from({ length: 30 }, (_, n) => crew.apply(sub(n))!.name);
    expect(taken.filter((name) => name.startsWith("Ada"))).toEqual([]);
    expect(taken.slice(22, 25)).toEqual(["Matz", "Linus 2", "Grace 2"]);
  });

  it("gives two live main agents different colors", () => {
    const { crew } = setup();
    expect(view(crew).color).not.toBe(view(crew, { sessionId: "s2" }).color);
  });
});
