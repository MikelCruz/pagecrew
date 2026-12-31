import { DEMO_SESSION } from "../shared/demo";
import type { AgentView, HookEvent } from "../shared/types";

export const NAMES: readonly string[] = [
  "Ada", "Linus", "Grace", "Alan", "Joan", "Ken", "Hedy", "Dennis",
  "Radia", "Guido", "Lynn", "Brian", "Jean", "Bjarne", "Anita", "Tim",
  "Fran", "Edsger", "Sophie", "Don", "Mary", "Rob", "Karen", "Matz",
];

const COLORS = 6;
const IDLE_MS = 60_000;
const FINISHED_LIMIT = 500;

/** A slot is a position in the endless series of names: Ada, ..., Matz, Ada 2, ... */
interface Member {
  view: AgentView;
  slot: number;
  toolUseId?: string;
  lastSeen: number;
}

export function agentKey(e: Pick<HookEvent, "sessionId" | "agentId">): string {
  return e.agentId === undefined ? e.sessionId : `${e.sessionId}/${e.agentId}`;
}

/** Ada, Ada 2, ...: the names kept for main agents. */
const isAda = (slot: number) => slot % NAMES.length === 0;

function slotName(slot: number): string {
  const series = Math.floor(slot / NAMES.length) + 1;
  const name = NAMES[slot % NAMES.length];
  return series === 1 ? name : `${name} ${series}`;
}

export function createCrew(opts: {
  now(): number;
  toRelative(file: string): string;
  onChange(agents: AgentView[]): void;
}) {
  const live = new Map<string, Member>();
  // Slots claimed by agents that left, in the order they left. A slot has at most
  // one owner, live or departed, so this never outgrows the busiest moment.
  const departed = new Map<string, number>();
  const finished = new Set<string>();
  let seq = 0;

  const snapshot = (): AgentView[] => Array.from(live.values(), (m) => ({ ...m.view }));
  const changed = () => opts.onChange(snapshot());

  function takeSlot({ sessionId, agentId }: HookEvent): number {
    const key = agentKey({ sessionId, agentId });
    const own = departed.get(key);
    if (own !== undefined) {
      departed.delete(key);
      return own;
    }

    const busy = new Set(Array.from(live.values(), (m) => m.slot));
    const claimed = new Set(departed.values());
    const free = (slot: number) => !busy.has(slot) && !claimed.has(slot);
    if (agentId === undefined) {
      let slot = 0;
      while (!free(slot)) slot += NAMES.length;
      return slot;
    }
    // The demo has no main agent, and its first one is to be Ada.
    const allowed = (slot: number) => sessionId === DEMO_SESSION || !isAda(slot);
    for (let slot = 0; slot < NAMES.length; slot++) {
      if (allowed(slot) && free(slot)) return slot;
    }
    for (const [owner, slot] of departed) {
      if (slot < NAMES.length && !isAda(slot)) {
        departed.delete(owner);
        return slot;
      }
    }

    let slot = NAMES.length;
    while (busy.has(slot) || !allowed(slot)) slot++;
    for (const [owner, held] of departed) {
      if (held === slot) departed.delete(owner);
    }
    return slot;
  }

  function markFinished(toolUseId: string): void {
    finished.add(toolUseId);
    if (finished.size > FINISHED_LIMIT) finished.delete(finished.values().next().value!);
  }

  function start(e: HookEvent, key: string, member: Member | undefined): AgentView | null {
    const { tool, file, toolUseId } = e;
    if (!tool || !file || (toolUseId !== undefined && finished.has(toolUseId))) return null;

    const repeated =
      toolUseId !== undefined && member?.toolUseId === toolUseId && member.view.phase === "active";
    if (repeated) return null;

    const slot = member?.slot ?? takeSlot(e);
    const view: AgentView = {
      id: key,
      name: slotName(slot),
      type: e.agentType ?? member?.view.type ?? (e.agentId === undefined ? "main" : "agent"),
      // The shift by series tells Ada and Ada 2 apart.
      color: (slot + Math.floor(slot / NAMES.length)) % COLORS,
      action: tool === "Read" ? "read" : "edit",
      phase: "active",
      file: opts.toRelative(file),
      seq: ++seq,
    };
    live.set(key, { view, slot, toolUseId, lastSeen: opts.now() });
    changed();
    return { ...view };
  }

  function finish(e: HookEvent, member: Member | undefined): AgentView | null {
    if (e.toolUseId === undefined) return null;
    markFinished(e.toolUseId);
    if (member?.toolUseId !== e.toolUseId || member.view.phase === "done") return null;

    member.view = { ...member.view, phase: "done", seq: ++seq };
    changed();
    return { ...member.view };
  }

  function remove(keys: string[]): AgentView | null {
    let removed: AgentView | null = null;
    for (const key of keys) {
      const member = live.get(key);
      if (!member) continue;
      live.delete(key);
      // A demo agent claims no name: real ones are to get the same as without a demo.
      if (!key.startsWith(`${DEMO_SESSION}/`)) departed.set(key, member.slot);
      removed = { ...member.view };
    }
    if (removed) changed();
    return removed;
  }

  // A stopped agent's unfinished calls are over: a late or repeated pre must not revive it.
  function stop(keys: string[]): AgentView | null {
    for (const key of keys) {
      const toolUseId = live.get(key)?.toolUseId;
      if (toolUseId !== undefined) markFinished(toolUseId);
    }
    return remove(keys);
  }

  function apply(e: HookEvent): AgentView | null {
    switch (e.kind) {
      case "agent-stop":
        return e.agentId === undefined ? null : stop([agentKey(e)]);
      case "session-stop":
        return stop([agentKey({ sessionId: e.sessionId })]);
      case "session-end": {
        const main = agentKey({ sessionId: e.sessionId });
        const sub = agentKey({ sessionId: e.sessionId, agentId: "" });
        const ofSession = (key: string) => key === main || key.startsWith(sub);
        const removed = stop([...live.keys()].filter(ofSession));
        // The session is over: nobody will come back for its names.
        for (const key of departed.keys()) if (ofSession(key)) departed.delete(key);
        return removed;
      }
    }

    const key = agentKey(e);
    const member = live.get(key);
    if (member) member.lastSeen = opts.now();
    return e.kind === "pre" ? start(e, key, member) : finish(e, member);
  }

  function sweep(): void {
    const limit = opts.now() - IDLE_MS;
    remove([...live].filter(([, m]) => m.lastSeen <= limit).map(([key]) => key));
  }

  return { apply, sweep, snapshot };
}
