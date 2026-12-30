/** Longest wait of a change, from the moment Vite reports it. */
export const MAX_HOLD_MS = 700;
/** Longest wait for an event that comes after its change. Part of the time above. */
export const GRACE_MS = 100;
/** How long a file that an agent touched is expected to change by its hand. */
export const KNOWN_MS = 60_000;

/**
 * After this, an event does not belong to an earlier change, and two edits did not start
 * together: the hook lives 300 ms at most.
 */
const LATE_MS = 400;
const UNSETTLED_MS = 60_000;
const SETTLED_MS = 2_000;

/** An edit announced by an agent. It serves for one change. */
interface Pre {
  agentId: string;
  seq: number;
  toolUseId: string;
  at: number;
  settledAt?: number;
  arrived: boolean;
  release?(): void;
}

interface FileState {
  /** When each agent last read or edited the file. */
  touched: Map<string, number>;
  /** Not spent yet, oldest first. */
  pres: Pre[];
  /** Changes in their grace wait, oldest first. */
  waiting: ((pre: Pre) => void)[];
  /** When each change that went without a pre happened. Each claims one that comes late. */
  unpaired: number[];
}

/**
 * Pairs the changes that Vite sees with the edits that agents announce, in whichever order
 * they come, and delays each change until the cursor of its agent has arrived.
 * Files must always be given by the same path.
 */
export function createHold(opts: { now(): number; canHold(): boolean; isLive(agentId: string): boolean }) {
  const { now, canHold, isLive } = opts;
  const files = new Map<string, FileState>();
  /** Spent, with a change waiting for the cursor. */
  const holding = new Set<Pre>();

  const isValid = (pre: Pre) =>
    now() - pre.at < UNSETTLED_MS && (pre.settledAt === undefined || now() - pre.settledAt < SETTLED_MS);
  const isRecent = (touchedAt: number) => now() - touchedAt < KNOWN_MS;

  function forgetOld(): void {
    for (const [file, state] of files) {
      for (const [agentId, at] of state.touched) if (!isRecent(at)) state.touched.delete(agentId);
      state.pres = state.pres.filter(isValid);
      state.unpaired = state.unpaired.filter((at) => now() - at <= LATE_MS);
      const { touched, pres, waiting, unpaired } = state;
      if (touched.size + pres.length + waiting.length + unpaired.length === 0) files.delete(file);
    }
  }

  function stateOf(file: string): FileState {
    forgetOld();
    let state = files.get(file);
    if (!state) files.set(file, (state = { touched: new Map(), pres: [], waiting: [], unpaired: [] }));
    return state;
  }

  /**
   * An agent makes its edits one by one, or starts them together. So when it starts something
   * else, an older edit is over, and if its change has not come it never will: the edit was
   * denied or interrupted, or changed nothing.
   */
  function dropOver(agentId: string): void {
    const isOver = (pre: Pre) => pre.agentId === agentId && now() - (pre.settledAt ?? pre.at) > LATE_MS;
    for (const state of files.values()) state.pres = state.pres.filter((pre) => !isOver(pre));
  }

  function nextPre(state: FileState): Promise<Pre | undefined> {
    return new Promise((resolve) => {
      const take = (pre: Pre) => {
        clearTimeout(timer);
        resolve(pre);
      };
      const timer = setTimeout(() => {
        state.waiting.splice(state.waiting.indexOf(take), 1);
        resolve(undefined);
      }, GRACE_MS);
      state.waiting.push(take);
    });
  }

  function arrival(pre: Pre, limit: number): Promise<void> {
    if (pre.arrived || limit <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const release = () => {
        clearTimeout(timer);
        holding.delete(pre);
        resolve();
      };
      const timer = setTimeout(release, limit);
      pre.release = release;
      holding.add(pre);
    });
  }

  return {
    /** The agent read or edited this file. When it is the end of an edit, call `settled` first. */
    touch(file: string, agentId: string): void {
      dropOver(agentId);
      stateOf(file).touched.set(agentId, now());
    },

    /** The agent is about to edit this file, and its cursor flies there as number `seq`. */
    expect(file: string, agentId: string, seq: number, toolUseId: string): void {
      const state = stateOf(file);
      // Too late for its own change, so it must not serve for the next one.
      if (state.unpaired.shift() !== undefined) return;
      const pre: Pre = { agentId, seq, toolUseId, at: now(), arrived: false };
      const take = state.waiting.shift();
      if (take) take(pre);
      else state.pres.push(pre);
    },

    /** The cursor of the agent has arrived at number `seq`, and so at any before it. */
    arrived(agentId: string, seq: number): void {
      for (const pre of [...holding, ...[...files.values()].flatMap(({ pres }) => pres)]) {
        if (pre.agentId !== agentId || pre.seq > seq) continue;
        pre.arrived = true;
        pre.release?.();
      }
    },

    /** The edit ended. */
    settled(file: string, toolUseId: string, failed: boolean): void {
      const state = stateOf(file);
      if (failed) state.pres = state.pres.filter((pre) => pre.toolUseId !== toolUseId);
      for (const pre of state.pres) if (pre.toolUseId === toolUseId) pre.settledAt ??= now();
    },

    /** Resolves when a change of this file can reach the page. */
    async wait(file: string): Promise<void> {
      const start = now();
      const state = stateOf(file);
      let pre = state.pres.shift();
      if (!pre && canHold() && [...state.touched.keys()].some(isLive)) pre = await nextPre(state);
      if (!pre) {
        state.unpaired.push(start);
        return;
      }
      if (canHold()) await arrival(pre, MAX_HOLD_MS - (now() - start));
    },
  };
}
