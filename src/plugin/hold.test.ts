import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHold, GRACE_MS, KNOWN_MS, MAX_HOLD_MS } from "./hold";

const A = "/app/src/A.jsx";
const B = "/app/src/B.jsx";
const C = "/app/src/C.jsx";

let live: Set<string>;
let canHold: boolean;
let hold: ReturnType<typeof createHold>;

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  live = new Set(["ada", "linus"]);
  canHold = true;
  hold = createHold({ now: () => Date.now(), canHold: () => canHold, isLive: (id) => live.has(id) });
});

afterEach(() => {
  vi.useRealTimers();
});

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Starts a change and tells how long it waited, or undefined while it waits. */
function change(file: string): { waited: number | undefined } {
  const start = Date.now();
  const result: { waited: number | undefined } = { waited: undefined };
  void hold.wait(file).then(() => {
    result.waited = Date.now() - start;
  });
  return result;
}

/** What index.ts does with the pre of an edit. */
function pre(file: string, toolUseId: string, seq = 1, agent = "ada"): void {
  hold.touch(file, agent);
  hold.expect(file, agent, seq, toolUseId);
}

describe("a pre before the change", () => {
  it("lets a change without one go at once", async () => {
    const edit = change(A);
    await pass(0);
    expect(edit.waited).toBe(0);
  });

  it("holds for 700 ms at most", async () => {
    pre(A, "t1");
    const edit = change(A);
    await pass(MAX_HOLD_MS - 1);
    expect(edit.waited).toBeUndefined();
    await pass(1);
    expect(edit.waited).toBe(700);
  });

  it("holds until the agent arrives", async () => {
    pre(A, "t1");
    const edit = change(A);
    await pass(200);
    hold.arrived("ada", 1);
    await pass(0);
    expect(edit.waited).toBe(200);
  });

  it("does not hold if the agent was already there", async () => {
    pre(A, "t1");
    hold.arrived("ada", 1);
    const edit = change(A);
    await pass(0);
    expect(edit.waited).toBe(0);
  });

  it("does not take an older arrival, or one of another agent", async () => {
    pre(A, "t1", 5);
    hold.arrived("ada", 4);
    const edit = change(A);
    hold.arrived("ada", 4);
    hold.arrived("linus", 9);
    await pass(300);
    expect(edit.waited).toBeUndefined();
  });

  it("takes a later arrival, since the post also moves the number", async () => {
    pre(A, "t1", 5);
    const edit = change(A);
    await pass(50);
    hold.arrived("ada", 6);
    await pass(0);
    expect(edit.waited).toBe(50);
  });

  it("holds several files side by side", async () => {
    [A, B, C].forEach((file, index) => pre(file, `t${index}`, index + 1));
    const edits = [A, B, C].map(change);
    await pass(700);
    expect(edits.map(({ waited }) => waited)).toEqual([700, 700, 700]);
  });

  it("holds each change for the agent of its own pre", async () => {
    pre(A, "t1", 1, "ada");
    pre(A, "t2", 2, "linus");
    const first = change(A);
    const second = change(A);
    hold.arrived("linus", 2);
    await pass(0);
    expect([first.waited, second.waited]).toEqual([undefined, 0]);
    await pass(30);
    hold.arrived("ada", 1);
    await pass(0);
    expect(first.waited).toBe(30);
  });
});

describe("the grace wait", () => {
  it("holds for a pre that comes during it", async () => {
    hold.touch(A, "ada");
    const edit = change(A);
    await pass(40);
    pre(A, "t1");
    await pass(150);
    expect(edit.waited).toBeUndefined();
    hold.arrived("ada", 1);
    await pass(0);
    expect(edit.waited).toBe(190);
  });

  it("counts in the 700 ms", async () => {
    hold.touch(A, "ada");
    const edit = change(A);
    await pass(40);
    pre(A, "t1");
    await pass(659);
    expect(edit.waited).toBeUndefined();
    await pass(1);
    expect(edit.waited).toBe(700);
  });

  it("ends after 100 ms without a pre", async () => {
    hold.touch(A, "ada");
    const edit = change(A);
    await pass(GRACE_MS - 1);
    expect(edit.waited).toBeUndefined();
    await pass(1);
    expect(edit.waited).toBe(100);
  });

  it("is only for the file that was touched", async () => {
    hold.touch(A, "ada");
    const edit = change(B);
    await pass(0);
    expect(edit.waited).toBe(0);
  });

  it("is for files touched less than a minute ago", async () => {
    hold.touch(A, "ada");
    hold.touch(B, "ada");
    await pass(KNOWN_MS - 1);
    const known = change(A);
    await pass(1);
    const forgotten = change(B);
    await pass(0);
    expect([known.waited, forgotten.waited]).toEqual([undefined, 0]);
    await pass(99);
    expect(known.waited).toBe(100);
  });

  it("needs one of the agents that touched the file to be live", async () => {
    hold.touch(A, "ada");
    hold.touch(A, "linus");
    hold.touch(B, "ada");
    live.delete("ada");
    const [other, gone] = [change(A), change(B)];
    await pass(0);
    expect([other.waited, gone.waited]).toEqual([undefined, 0]);
  });

  it("runs side by side for several files", async () => {
    hold.touch(A, "ada");
    hold.touch(B, "ada");
    const edits = [change(A), change(B)];
    await pass(100);
    expect(edits.map(({ waited }) => waited)).toEqual([100, 100]);
  });

  it("gives a pre to the change that has waited longest", async () => {
    hold.touch(A, "ada");
    const first = change(A);
    await pass(20);
    const second = change(A);
    await pass(20);
    pre(A, "t1");
    await pass(80);
    expect([first.waited, second.waited]).toEqual([undefined, 100]);
    hold.arrived("ada", 1);
    await pass(0);
    expect(first.waited).toBe(120);
  });
});

describe("each pre serves one change", () => {
  it("gives the second change at most the grace", async () => {
    pre(A, "t1");
    const first = change(A);
    const second = change(A);
    await pass(100);
    expect([first.waited, second.waited]).toEqual([undefined, 100]);
    await pass(600);
    expect(first.waited).toBe(700);
  });

  it("spends one that comes too late, and not that of the next edit", async () => {
    hold.touch(A, "ada");
    change(A);
    await pass(150);
    pre(A, "late", 1);
    await pass(10);

    const next = change(A);
    await pass(10);
    pre(A, "own", 2);
    hold.arrived("ada", 1);
    await pass(200);
    expect(next.waited).toBeUndefined();
    hold.arrived("ada", 2);
    await pass(0);
    expect(next.waited).toBe(210);
  });

  it("spends a late one before looking at a change that waits", async () => {
    hold.touch(A, "ada");
    change(A);
    await pass(120);
    const next = change(A);
    await pass(30);
    pre(A, "late");
    await pass(70);
    expect(next.waited).toBe(100);
  });

  it("spends a late one of a file nobody had touched", async () => {
    change(A);
    await pass(30);
    pre(A, "late");
    const next = change(A);
    await pass(100);
    expect(next.waited).toBe(100);
  });

  it.each([
    [400, 100],
    [401, 700],
  ])("counts one as late up to 400 ms after the change (%i ms)", async (delay, waited) => {
    change(A);
    await pass(delay);
    pre(A, "t1");
    const next = change(A);
    await pass(700);
    expect(next.waited).toBe(waited);
  });

  it("spends as many late ones as changes went without", async () => {
    change(A);
    change(A);
    await pass(30);
    pre(A, "late-1", 1);
    pre(A, "late-2", 2);
    pre(A, "own", 3);
    const next = change(A);
    await pass(700);
    expect(next.waited).toBe(700);
  });
});

describe("a pre that is no longer valid", () => {
  it("does not hold once its edit failed", async () => {
    pre(A, "t1");
    hold.settled(A, "t1", true);
    const edit = change(A);
    await pass(100);
    expect(edit.waited).toBe(100);
  });

  it("leaves the one of another agent as it was", async () => {
    pre(A, "t1", 1, "ada");
    pre(A, "t2", 2, "linus");
    hold.settled(A, "t1", true);
    const edit = change(A);
    await pass(50);
    hold.arrived("ada", 1);
    await pass(0);
    expect(edit.waited).toBeUndefined();
    hold.arrived("linus", 2);
    await pass(0);
    expect(edit.waited).toBe(50);
  });

  it.each([
    [1_999, 700],
    [2_000, 100],
  ])("lasts 2000 ms after its post (%i ms)", async (delay, waited) => {
    pre(A, "t1");
    hold.settled(A, "t1", false);
    await pass(delay);
    const edit = change(A);
    await pass(700);
    expect(edit.waited).toBe(waited);
  });

  it.each([
    [59_999, 700],
    [60_000, 100],
  ])("lasts a minute without a post (%i ms)", async (delay, waited) => {
    pre(A, "t1");
    await pass(delay);
    hold.touch(A, "linus");
    const edit = change(A);
    await pass(700);
    expect(edit.waited).toBe(waited);
  });
});

describe("an edit that never happened", () => {
  it("leaves the hold to the retry", async () => {
    pre(A, "denied", 1);
    hold.arrived("ada", 1);
    await pass(5_000);
    pre(A, "retry", 2);
    const edit = change(A);
    await pass(50);
    expect(edit.waited).toBeUndefined();
    hold.arrived("ada", 2);
    await pass(0);
    expect(edit.waited).toBe(50);
  });

  it("leaves it too if the retry is seen before its pre, once the agent did something else", async () => {
    pre(A, "denied", 1);
    hold.arrived("ada", 1);
    await pass(5_000);
    hold.touch(B, "ada");
    const edit = change(A);
    await pass(40);
    pre(A, "retry", 3);
    await pass(100);
    expect(edit.waited).toBeUndefined();
    hold.arrived("ada", 3);
    await pass(0);
    expect(edit.waited).toBe(140);
  });

  it("leaves it too if it ended well but changed nothing", async () => {
    pre(A, "same", 1);
    hold.settled(A, "same", false);
    hold.arrived("ada", 2);
    await pass(1_000);
    pre(A, "retry", 3);
    const edit = change(A);
    await pass(50);
    expect(edit.waited).toBeUndefined();
  });

  it("cannot be told from one that was approved late, which is not delayed", async () => {
    pre(A, "t1", 1);
    hold.arrived("ada", 1);
    await pass(5_000);
    const edit = change(A);
    await pass(0);
    expect(edit.waited).toBe(0);
  });

  it("is not one that was approved late and has just ended", async () => {
    pre(A, "t1", 1);
    hold.arrived("ada", 1);
    await pass(5_000);
    hold.settled(A, "t1", false);
    hold.touch(A, "ada");
    const edit = change(A);
    await pass(0);
    expect(edit.waited).toBe(0);
  });

  it("is not one in progress at the same time as another of its agent", async () => {
    pre(A, "t1", 1);
    await pass(400);
    pre(A, "t2", 2);
    const first = change(A);
    const second = change(A);
    await pass(10);
    hold.arrived("ada", 1);
    await pass(10);
    hold.arrived("ada", 2);
    await pass(0);
    expect([first.waited, second.waited]).toEqual([10, 20]);
  });

  it("is not one of another agent", async () => {
    pre(A, "t1", 1, "ada");
    await pass(5_000);
    hold.touch(B, "linus");
    const edit = change(A);
    await pass(50);
    hold.arrived("ada", 1);
    await pass(0);
    expect(edit.waited).toBe(50);
  });
});

describe("when nothing can be held", () => {
  it("does not wait, not even the grace", async () => {
    canHold = false;
    pre(A, "t1");
    hold.touch(B, "ada");
    const edits = [change(A), change(B)];
    await pass(0);
    expect(edits.map(({ waited }) => waited)).toEqual([0, 0]);
  });

  it("still spends the pre of the change", async () => {
    pre(A, "t1");
    canHold = false;
    change(A);
    await pass(0);
    canHold = true;
    const next = change(A);
    await pass(100);
    expect(next.waited).toBe(100);
  });

  it("still spends the pre that comes after the change", async () => {
    hold.touch(A, "ada");
    canHold = false;
    change(A);
    await pass(30);
    canHold = true;
    pre(A, "t1");
    const next = change(A);
    await pass(100);
    expect(next.waited).toBe(100);
  });

  it("does not start to hold if the last tab left during the grace", async () => {
    hold.touch(A, "ada");
    const edit = change(A);
    await pass(40);
    canHold = false;
    pre(A, "t1");
    await pass(0);
    expect(edit.waited).toBe(40);
  });
});
