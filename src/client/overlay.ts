// The layer over the app: one cursor per agent and a frame on what it reads or edits.
import type { AgentView } from "../shared/types";
import { isCovered } from "./cover";
import { duration, type Flight, MAX_MS, MIN_MS, type Point, sample, takeOff } from "./engine";
import { type Box, boxOf, edgePoint, firstFree, intersect, isInView } from "./geometry";
import { isInside, isSeen, MODALS, openModals } from "./seen";
import { ARROW, COLORS, HOST_STYLE, STYLES } from "./styles";
import { isUpdateOf } from "./update";

type Group = Element[];
type Place = "component" | "edge" | "side";

const READ_MS = 1200;
const READ_FADE_MS = 300;
const EDIT_MS = 2000;
const EXIT_MS = 260;
const EXIT_DRIFT = { x: 34, y: 46 };
const MAX_COPIES = 12;
/** Between the frames of agents on the same component. */
const RING_GAP = 6;
/** The server holds a change for 700 ms at most, part of them gone when the event arrives. */
const EDIT_FLIGHT_MS = 500;
/** Moving to the edge or the side and back, when the component scrolls or goes away. */
const HOP_MS = 200;
/** How often to look again, as the page changes, for a file that paints nothing yet. */
const SEARCH_MS = 500;
/** How often to try whether something is painted over an element. */
const COVER_MS = 100;
/** From the tip of a cursor to its name. */
const TAG: Point = { x: 12, y: 14 };
/** The same for a compact cursor, whose name goes under the arrow. */
const COMPACT_TAG: Point = { x: 2, y: 16 };
/** Below this width, agents that wait or share a component show only their name. */
const NARROW = 520;
/** How long a resting cursor or label takes to make room. */
const SLIDE_MS = 250;

interface Size {
  w: number;
  h: number;
}

interface Cursor {
  root: HTMLElement;
  arrow: HTMLElement;
  tag: HTMLElement;
  type: HTMLElement;
  file: HTMLElement;
  /** Size of the tag with and without the file, in full and compact. */
  sizes: Record<"full" | "compact", { short: Size; long: Size }>;
}

interface Frame {
  root: HTMLElement;
  ring: HTMLElement;
}

/** Where something rests, so that it stays there, and moves smoothly if it cannot. */
interface Rest {
  spot?: number;
  /** What its spot is measured from: if that moves, it follows at once. */
  anchor: string;
  to: Point;
  drawn: Point;
  slide: { x: number; y: number; start: number } | null;
}

interface Agent {
  view: AgentView;
  cursor: Cursor;
  frame: Frame;
  label: HTMLElement;
  labelSize: Size;
  copies: Frame[];
  groups: Group[];
  group: Group | null;
  pos: Point | null;
  offset: Point;
  /** How far the arrow is turned now. */
  turn: number;
  place: Place | null;
  flight: (Flight & { offset: Point; turn: number; velocity: Point | null }) | null;
  cursorRest: Rest | null;
  labelRest: Rest | null;
  compact: boolean;
  /** The name on its way from compact to full. */
  widen: { from: number; start: number } | null;
  /** Whether any copy of the current file has been seen. */
  seen: boolean;
  /** Longest the next flight may take; 0 when there is none to make. */
  takeOff: number;
  /** Put in place without flights: it was there before the page. */
  quiet: boolean;
  /** When the cursor got to its current target. */
  landedAt: number | null;
  doneAt: number | null;
  updatedAt: number;
  framed: boolean;
}

interface Target {
  place: Place;
  pos: Point;
  offset: Point;
  rotation: number;
  anchor: string;
  spot: number;
}

const NOTHING: Box = { x: 0, y: 0, w: 0, h: 0 };
const hidden = () => document.visibilityState !== "visible";
/** The same angle, between -180 and 180 degrees. */
const shortest = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const keyOf = ({ x, y, w, h }: Box) => `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;

/** Where to draw what rests at `to`: there, unless it has to move for something else than its anchor. */
function settle(rest: Rest | null, spot: number, anchor: string, to: Point, now: number, still: boolean): Rest {
  let slide = still ? null : (rest?.slide ?? null);
  if (!still && rest && rest.anchor === anchor && Math.hypot(to.x - rest.to.x, to.y - rest.to.y) > 0.5) {
    slide = { x: rest.drawn.x - to.x, y: rest.drawn.y - to.y, start: now };
  }
  const left = slide ? Math.max(0, 1 - (now - slide.start) / SLIDE_MS) ** 3 : 0;
  if (left === 0) slide = null;
  const drawn = { x: to.x + (slide?.x ?? 0) * left, y: to.y + (slide?.y ?? 0) * left };
  return { spot, anchor, to, drawn, slide };
}

function element(tag: string, className: string, part?: string, id?: string): HTMLElement {
  const made = document.createElement(tag);
  made.className = className;
  if (part) made.dataset.part = part;
  if (id !== undefined) made.dataset.agent = id;
  return made;
}

function setStyle(target: HTMLElement, name: "transform" | "width" | "height" | "opacity" | "inset", value: string): void {
  if (target.style[name] !== value) target.style[name] = value;
}

const move = (target: HTMLElement, x: number, y: number) => setStyle(target, "transform", `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`);

function makeFrame(id: string, color: string, kind: string): Frame {
  const root = element("div", "frame", "frame", id);
  root.dataset.kind = kind;
  root.style.setProperty("--c", color);
  root.hidden = true;
  const ring = element("div", "ring");
  ring.append(...[0, 1, 2, 3].map(() => document.createElement("i")));
  root.append(ring);
  return { root, ring };
}

function fileName(file: string): string {
  const parts = file.split("/");
  const name = parts.at(-1)!;
  return /^index\./.test(name) && parts.length > 1 ? `${parts.at(-2)}/${name}` : name;
}

/** Ancestors that cut off what overflows them. */
function clippersOf(start: Element): Element[] {
  const found: Element[] = [];
  let position = getComputedStyle(start).position;
  for (let node = start.parentElement; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
    if (position === "fixed") break;
    const style = getComputedStyle(node);
    // An absolute element escapes the ancestors that are not positioned.
    if (position === "absolute" && style.position === "static") continue;
    position = style.position;
    if (style.overflowX !== "visible" || style.overflowY !== "visible") found.push(node);
  }
  return found;
}

export function createOverlay({
  resolve,
  onArrived,
  reduced,
}: {
  resolve(file: string): Element[][];
  onArrived(id: string, seq: number): void;
  reduced: boolean;
}): { update(agents: AgentView[]): void; destroy(): void } {
  const agents = new Map<string, Agent>();
  /** Highest `seq` reported for each agent, and whether the tab was hidden then. */
  const reported = new Map<string, { seq: number; hidden: boolean }>();
  let latest: AgentView[] = [];
  let clippers = new WeakMap<Element, Element[]>();
  let layer: { host: HTMLElement; frames: HTMLElement; names: HTMLElement; observer: MutationObserver } | null = null;
  let raf = 0;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let first = true;
  let failed = false;
  let pageChanged = false;
  let remeasure = false;
  let searchedAt = 0;
  /** Elements that may cover the page, looked for again when it changes. */
  let candidates: Element[] | null = null;
  let modals: Element[] = [];
  let covers = new WeakMap<Element, { at: number; covered: boolean }>();
  /** The groups of each file that show, shared by its agents and looked for now and then. */
  const showing = new Map<string, { at: number; groups: Group[] }>();

  function report(id: string, seq: number): void {
    if ((reported.get(id)?.seq ?? 0) >= seq) return;
    reported.set(id, { seq, hidden: hidden() });
    onArrived(id, seq);
  }

  const reportLanded = () => {
    for (const [id, agent] of agents) if (!agent.flight && agent.landedAt !== null) report(id, agent.view.seq);
  };

  /** Any error removes the layer for good, and arrivals go back to being immediate. */
  function guard(run: () => void): void {
    if (failed) return;
    try {
      run();
    } catch (error) {
      failed = true;
      console.warn("[pagecrew] Could not show the agents.", error);
      try {
        teardown();
        document.querySelectorAll("[data-pagecrew]").forEach((host) => host.remove());
      } finally {
        for (const { id, seq } of latest) report(id, seq);
      }
    }
  }

  // Layer

  /** Puts the layer back above a dialog or popover the app has just opened. */
  function raise(): void {
    const host = layer?.host;
    if (!host?.showPopover) return;
    if (host.matches(":popover-open")) host.hidePopover();
    host.showPopover();
  }

  const onToggle = (event: Event) =>
    guard(() => {
      if (event.target !== layer?.host && (event as ToggleEvent).newState === "open") raise();
    });
  const onResize = () => {
    remeasure = true;
  };
  const onVisibility = () =>
    guard(() => {
      if (hidden()) {
        // No animation frames from now on.
        for (const agent of agents.values()) {
          if (agent.flight) agent.pos = null;
          agent.flight = null;
        }
        layout(performance.now(), true);
        reportLanded();
      } else {
        // What was said while hidden did not count for the server.
        for (const [id, sent] of reported) if (sent.hidden) reported.delete(id);
        reportLanded();
      }
    });
  const onUpdate = (payload: { updates: { path: string; acceptedPath: string }[] }) =>
    guard(() => {
      const now = performance.now();
      const changed = payload.updates.flatMap(({ path, acceptedPath }) => [path, acceptedPath]);
      for (const agent of agents.values()) {
        // Only the frames of what changed: the others must expire.
        const touched = changed.some((url) => isUpdateOf(url, agent.view.file));
        if (touched && agent.view.action === "edit" && now < frameEnd(agent)) agent.updatedAt = now;
      }
      // React Refresh applies the change a little after this event.
      timers.forEach(clearTimeout);
      timers = [0, 60, 250].map((delay) =>
        setTimeout(() => {
          guard(() => {
            clippers = new WeakMap();
            searchAgain([...agents.values()]);
          });
        }, delay),
      );
    });

  function build() {
    if (layer) return layer;
    const host = element("div", "");
    host.removeAttribute("class");
    host.setAttribute("data-pagecrew", "");
    host.setAttribute("aria-hidden", "true");
    host.setAttribute("popover", "manual");
    host.style.cssText = HOST_STYLE;
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = STYLES;
    // Every frame is painted before the first name, so none covers a name.
    const frames = element("div", "");
    const names = element("div", "");
    shadow.append(style, frames, names);
    document.documentElement.append(host);
    host.showPopover?.();

    const observer = new MutationObserver((records) =>
      guard(() => {
        for (const record of records) {
          candidates = null;
          if (record.type === "attributes") {
            const target = record.target as HTMLDialogElement;
            if (target instanceof HTMLDialogElement && target.open) raise();
          } else if (![...record.addedNodes, ...record.removedNodes].includes(host)) pageChanged = true;
        }
      }),
    );
    observer.observe(document.documentElement, { subtree: true, childList: true, attributeFilter: ["open", "aria-modal"] });
    document.addEventListener("toggle", onToggle, true);
    document.addEventListener("visibilitychange", onVisibility);
    addEventListener("resize", onResize);
    import.meta.hot?.on("vite:afterUpdate", onUpdate);
    return (layer = { host, frames, names, observer });
  }

  function teardown(): void {
    cancelAnimationFrame(raf);
    raf = 0;
    timers.forEach(clearTimeout);
    if (!layer) return;
    layer.observer.disconnect();
    layer.host.remove();
    layer = null;
    candidates = null;
    showing.clear();
    modals = [];
    document.removeEventListener("toggle", onToggle, true);
    document.removeEventListener("visibilitychange", onVisibility);
    removeEventListener("resize", onResize);
    import.meta.hot?.off?.("vite:afterUpdate", onUpdate);
  }

  // Agents

  function measure(agent: Agent): void {
    const { cursor, label } = agent;
    const hiddenLabel = label.hidden;
    label.hidden = false;
    agent.labelSize = { w: label.offsetWidth, h: label.offsetHeight };
    label.hidden = hiddenLabel;
    const hiddenFile = cursor.file.hidden;
    cursor.tag.style.width = "";
    const size = () => ({ w: cursor.tag.offsetWidth, h: cursor.tag.offsetHeight });
    for (const mode of ["full", "compact"] as const) {
      cursor.root.classList.toggle("compact", mode === "compact");
      cursor.file.hidden = false;
      const long = size();
      cursor.file.hidden = true;
      cursor.sizes[mode] = { long, short: size() };
    }
    cursor.root.classList.toggle("compact", agent.compact);
    cursor.file.hidden = hiddenFile;
  }

  function add(view: AgentView): Agent {
    const color = COLORS[view.color % COLORS.length];
    const root = element("div", "cursor", "cursor", view.id);
    root.style.setProperty("--c", color);
    const arrow = element("div", "arrow");
    arrow.innerHTML = ARROW;
    const tag = element("div", "tag");
    const who = element("span", "who");
    const name = element("b", "");
    const type = element("span", "type");
    const file = element("span", "file");
    file.hidden = true;
    // Names and files come from outside: text only.
    name.textContent = view.name;
    type.textContent = ` · ${view.type}`;
    who.append(name, type);
    tag.append(who, file);
    root.append(tag, arrow);
    const label = element("div", "label", "label", view.id);
    label.style.setProperty("--c", color);
    label.hidden = true;
    const frame = makeFrame(view.id, color, view.action);
    build().frames.append(frame.root);
    build().names.append(label, root);
    const none = { w: 0, h: 0 };
    const unmeasured = { short: none, long: none };
    return {
      view,
      cursor: { root, arrow, tag, type, file, sizes: { full: unmeasured, compact: unmeasured } },
      frame,
      label,
      labelSize: none,
      copies: [],
      groups: [],
      group: null,
      pos: null,
      offset: TAG,
      turn: 0,
      place: null,
      flight: null,
      cursorRest: null,
      labelRest: null,
      compact: false,
      widen: null,
      seen: false,
      takeOff: MAX_MS,
      quiet: first,
      landedAt: null,
      doneAt: null,
      updatedAt: 0,
      framed: true,
    };
  }

  function leave(id: string, agent: Agent): void {
    // A save must not wait for a cursor that is gone.
    report(id, agent.view.seq);
    agents.delete(id);
    reported.delete(id);
    agent.frame.root.remove();
    agent.label.remove();
    agent.copies.forEach((copy) => copy.root.remove());
    const { root, tag } = agent.cursor;
    if (reduced || hidden()) return root.remove();
    // It drifts as it goes, but not so far that its name leaves the window.
    const { right, bottom } = tag.getBoundingClientRect();
    const x = clamp(document.documentElement.clientWidth - right - 1, 0, EXIT_DRIFT.x);
    const y = clamp(document.documentElement.clientHeight - bottom - 1, 0, EXIT_DRIFT.y);
    root.removeAttribute("data-part");
    root.animate?.([{}, { opacity: 0, translate: `${x}px ${y}px` }], { duration: EXIT_MS, easing: "ease-out", fill: "forwards" });
    setTimeout(() => root.remove(), EXIT_MS);
  }

  /** The first copy in view, or else the first with a box. */
  function choose(groups: Group[]): Group | null {
    const boxes = groups.map((group) => visibleBox(group));
    const view = viewport();
    let index = boxes.findIndex((box) => box && intersect(box, view));
    if (index === -1) index = groups.findIndex((group) => boxOf(seenOf(group, true)));
    return groups[index] ?? groups[0] ?? null;
  }

  /** Looks for the elements of some agents again, keeping the copy each one had. */
  function searchAgain(list: Agent[]): void {
    const found = new Map<string, Group[]>();
    lookForModals();
    for (const agent of list) {
      const { file } = agent.view;
      showing.delete(file);
      let groups = found.get(file);
      if (!groups) found.set(file, (groups = resolve(file)));
      const index = agent.group ? agent.groups.indexOf(agent.group) : -1;
      const same = groups.find((group) => agent.group?.some((one) => group.includes(one)));
      agent.group = same ?? (index === -1 ? choose(groups) : (groups[index] ?? choose(groups)));
      agent.groups = groups;
    }
  }

  /** Up to one more group than there are copies to outline, so that one can be the agent's own. */
  function showingOf({ view, groups }: Agent, now: number): Group[] {
    const last = showing.get(view.file);
    // With none to show, all of them were looked at: not again for a while.
    if (last && now - last.at < (last.groups.length ? COVER_MS : SEARCH_MS)) return last.groups;
    const found: Group[] = [];
    for (const group of groups) {
      if (!visibleBox(group)) continue;
      if (found.push(group) > MAX_COPIES) break;
    }
    showing.set(view.file, { at: now, groups: found });
    return found;
  }

  function apply(view: AgentView, now: number): void {
    let agent = agents.get(view.id);
    const added = !agent;
    if (!agent) agents.set(view.id, (agent = add(view)));
    const before = agent.view;
    // Same event as before: nothing to notice.
    if (!added && before.seq === view.seq) return;
    agent.view = view;
    const newFile = added || before.file !== view.file;
    if (!added) agent.quiet = false;
    if (newFile || before.action !== view.action) agent.doneAt = null;
    agent.frame.root.dataset.kind = view.action;

    // An edit must land sooner than a read may take to.
    const { flight } = agent;
    if (!newFile && before.action !== "edit" && view.action === "edit" && flight && flight.start + flight.ms - now > EDIT_FLIGHT_MS) {
      agent.takeOff = EDIT_FLIGHT_MS;
    }

    if (newFile) {
      const name = fileName(view.file);
      agent.cursor.file.textContent = name;
      agent.label.textContent = name;
      agent.group = null;
      agent.groups = [];
      agent.landedAt = null;
      agent.seen = false;
      agent.cursorRest = null;
      agent.labelRest = null;
      agent.takeOff = view.action === "edit" ? EDIT_FLIGHT_MS : MAX_MS;
      if (agent.flight) agent.flight.velocity ??= { x: 0, y: 0 };
      measure(agent);
      searchAgain([agent]);
    } else if (!agent.flight) {
      // A new event may move to a copy in view.
      const box = agent.group && visibleBox(agent.group);
      if (!box || !isInView(box, innerWidth, innerHeight)) {
        agent.group = null;
        searchAgain([agent]);
      }
    }
    if (view.phase === "active") {
      agent.doneAt = null;
      agent.framed = true;
      if (agent.landedAt !== null) agent.landedAt = now;
    } else {
      agent.doneAt ??= now;
      // A read that was over before the page loaded leaves nothing to show.
      if (agent.quiet && view.action === "read") agent.framed = false;
    }
  }

  // Layout

  function frameEnd({ view, landedAt, doneAt, updatedAt, framed }: Agent): number {
    if (!framed) return 0;
    if (view.action === "read") return landedAt === null ? Infinity : landedAt + READ_MS;
    return doneAt === null ? Infinity : Math.max(doneAt, landedAt ?? Infinity, updatedAt) + EDIT_MS;
  }

  function lookForModals(): void {
    candidates ??= Array.from(document.querySelectorAll(MODALS));
    modals = openModals(candidates);
  }

  /** The elements of a group that can be seen: not hidden, and not behind a modal. */
  const seenOf = (group: Group, away = false) =>
    group.filter((one) => isSeen(one, away) && (modals.length === 0 || isInside(one, modals)));

  const viewport = () => ({ x: 0, y: 0, w: innerWidth, h: innerHeight });

  /** Tried again at most every so often: hit testing is not for every frame. */
  function isHiddenUnder(group: Element[], part: Box): boolean {
    const now = performance.now();
    let last = covers.get(group[0]);
    if (!last || now - last.at >= COVER_MS) covers.set(group[0], (last = { at: now, covered: isCovered(group, part) }));
    return last.covered;
  }

  /** What shows of a group: its box, cut by the scrollers it is in. */
  function visibleBox(group: Group): Box | null {
    const seen = seenOf(group);
    let box = boxOf(seen);
    if (!box) return null;
    let list = clippers.get(seen[0]);
    if (!list) clippers.set(seen[0], (list = clippersOf(seen[0])));
    for (const clipper of list) {
      if (!box) break;
      const { x, y, width, height } = clipper.getBoundingClientRect();
      box = intersect(box, { x, y, w: width, h: height });
    }
    const part = box && intersect(box, viewport());
    return part && isHiddenUnder(seen, part) ? null : box;
  }

  /** Takes the preferred spot if it is free, or else the first one that is. */
  function claim(candidates: Box[], taken: Box[], view: Box, preferred?: number): number {
    const kept = preferred !== undefined && candidates[preferred] && firstFree([candidates[preferred]], taken, view) === 0;
    const index = kept ? preferred : Math.max(0, firstFree(candidates, taken, view));
    taken.push(candidates[index]);
    return index;
  }

  const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

  /** Where a name of this length starts, to be wholly inside. Sizes are whole pixels: one to spare. */
  const within = (start: number, length: number, room: number) => clamp(start, 1, room - length - 1);

  function labelSpot({ w, h }: Size, on: Box, taken: Box[], view: Box, preferred?: number): { box: Box; spot: number } {
    const left = clamp(on.x, 4, view.w - w - 4);
    const above = on.y - h - 4;
    const inside = Math.max(on.y, 0) + 4;
    const candidates: Box[] = [];
    for (const y of [above, above - h - 3, inside, inside + h + 3, above - 2 * (h + 3), inside + 2 * (h + 3)]) {
      for (let column = 0; column < 4; column++) candidates.push({ x: left + column * (w + 4), y, w, h });
    }
    const spot = claim(candidates, taken, view, preferred);
    return { box: candidates[spot], spot };
  }

  const sizeOf = (agent: Agent) => agent.cursor.sizes[agent.compact ? "compact" : "full"];
  const tagAt = (agent: Agent) => (agent.compact ? COMPACT_TAG : TAG);
  const keptSpot = (agent: Agent, place: Place) => (agent.place === place ? agent.cursorRest?.spot : undefined);

  function onComponent(agent: Agent, box: Box, taken: Box[], view: Box): Target {
    const { w, h } = sizeOf(agent).short;
    const tag = tagAt(agent);
    const x = clamp(Math.min(box.x + box.w - 8, view.w - 4 - tag.x - w), 4, view.w);
    const y = clamp(box.y + box.h - 6, 4, view.h - tag.y - h - 4);
    const spots: Box[] = [];
    for (const row of [0, 1, -1, 2, -2, -3, -4, -5]) {
      for (let column = 0; column < 6; column++) {
        spots.push({ x: x - column * (w + tag.x + 4), y: y + row * (h + tag.y + 2), w: w + tag.x, h: h + tag.y });
      }
    }
    const spot = claim(spots, taken, view, keptSpot(agent, "component"));
    return { place: "component", pos: { x: spots[spot].x, y: spots[spot].y }, offset: tag, rotation: 0, anchor: "", spot };
  }

  function atSide(agent: Agent, taken: Box[], view: Box): Target {
    const { w, h } = sizeOf(agent).long;
    const tag = tagAt(agent);
    const size = { w: w + tag.x, h: h + tag.y };
    const spots: Box[] = [];
    for (const row of [0, 1, 2, 3, -1, -2, -3, -4, 4, 5]) {
      spots.push({ x: view.w - size.w - (agent.compact ? 4 : 8), y: view.h * 0.4 + row * (size.h + 6), ...size });
    }
    const spot = claim(spots, taken, view, keptSpot(agent, "side"));
    const pos = { x: spots[spot].x, y: spots[spot].y };
    return { place: "side", pos, offset: tag, rotation: 0, anchor: keyOf(view), spot };
  }

  function atEdge(agent: Agent, box: Box, taken: Box[], view: Box): Target {
    const { w, h } = sizeOf(agent).long;
    const { x, y, angle } = edgePoint(box, view.w, view.h);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const vertical = Math.abs(sin) > Math.abs(cos);
    const spots = [0, 1, -1, 2, -2, 3, -3].map((step) => {
      const pos = {
        x: clamp(x + (vertical ? step * (w + 10) : 0), 16, view.w - 16),
        y: clamp(y + (vertical ? 0 : step * (h + 10)), 16, view.h - 16),
      };
      const tagX = clamp(pos.x - w / 2 - cos * (w / 2 + 16), 4, view.w - w - 4);
      const tagY = clamp(pos.y - h / 2 - sin * (h / 2 + 18), 4, view.h - h - 4);
      const left = Math.min(tagX, pos.x - 8);
      const top = Math.min(tagY, pos.y - 8);
      const used = { x: left, y: top, w: Math.max(tagX + w, pos.x + 8) - left, h: Math.max(tagY + h, pos.y + 8) - top };
      return { pos, offset: { x: tagX - pos.x, y: tagY - pos.y }, used };
    });
    const used = spots.map((one) => one.used);
    const spot = claim(used, taken, view, keptSpot(agent, "edge"));
    const { pos, offset } = spots[spot];
    // The arrow of the drawing points at -120 degrees.
    return { place: "edge", pos, offset, rotation: angle + (2 * Math.PI) / 3, anchor: keyOf(box), spot };
  }

  /** Reads every box, then places everything, then writes. */
  function layout(now: number, instant = false): void {
    if (!layer) return;
    const list = [...agents.values()];
    const gone = list.filter(({ group }) => group?.some((one) => !one.isConnected));
    if (pageChanged && now - searchedAt >= SEARCH_MS) {
      pageChanged = false;
      searchedAt = now;
      gone.push(...list.filter((agent) => !agent.group && !gone.includes(agent)));
    }
    if (gone.length > 0) searchAgain(gone);
    else lookForModals();
    if (remeasure) {
      remeasure = false;
      list.forEach(measure);
    }

    const view = { x: 0, y: 0, w: document.documentElement.clientWidth, h: document.documentElement.clientHeight };
    const files = new Set<string>();
    const boxes = list.map((agent) => {
      let shown = agent.group && visibleBox(agent.group);
      // Until one has been seen, the first that shows is the one.
      if (!shown && !agent.seen) {
        const other = showingOf(agent, now).find((group) => intersect(visibleBox(group) ?? NOTHING, view));
        if (other) {
          agent.group = other;
          shown = visibleBox(other);
        }
      }
      if (shown) agent.seen = true;
      let box = agent.group && boxOf(seenOf(agent.group, true));
      // Out of view, what is transparent may only be waiting for the scroll. In view it shows nothing.
      if (box && !shown && isInView(box, view.w, view.h)) box = null;
      const framed = shown !== null && intersect(shown, view) !== null && now < frameEnd(agent);
      let copies: Box[] = [];
      // One agent outlines the other copies of a file.
      if (framed && !files.has(agent.view.file)) {
        files.add(agent.view.file);
        for (const group of showingOf(agent, now)) {
          if (copies.length === MAX_COPIES) break;
          if (group.some((one) => agent.group!.includes(one))) continue;
          const copy = visibleBox(group);
          if (copy) copies.push(copy);
        }
      }
      return { box, shown, framed, copies };
    });

    // Frames of several agents on the same spot sit around each other.
    const same = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
    const rings = boxes.map(({ shown, framed }, i) => {
      const others = boxes.map((other, j) => ({ j, on: framed && other.framed && same(other.shown!, shown!) })).filter(({ on }) => on);
      return { inner: others.filter(({ j }) => j < i).length, spread: RING_GAP * Math.max(0, others.length - 1) };
    });
    /** A box with every frame around it: names go outside of all of them. */
    const around = (box: Box, by: number) => ({ x: box.x - by, y: box.y - by, w: box.w + 2 * by, h: box.h + 2 * by });

    // Names at rest choose first, so that newcomers and flights go around them.
    const taken: Box[] = [];
    const labels: ({ box: Box; spot: number } | null)[] = list.map(() => null);
    const targets: Target[] = [];
    const resting = list.map((agent) => !agent.flight && !agent.takeOff && agent.cursorRest !== null);
    for (const rested of [true, false]) {
      list.forEach((agent, i) => {
        const { shown, framed } = boxes[i];
        if (resting[i] !== rested || !framed) return;
        labels[i] = labelSpot(agent.labelSize, around(shown!, rings[i].spread), taken, view, agent.labelRest?.spot);
      });
      list.forEach((agent, i) => {
        if (resting[i] !== rested) return;
        const { box, shown } = boxes[i];
        const off = box !== null && !isInView(box, view.w, view.h);
        const part = !off && shown ? intersect(shown, view) : null;
        const compact = view.w < NARROW && !off && (part === null || rings[i].spread > 0);
        if (compact) agent.widen = null;
        else if (agent.compact) {
          const { sizes, file } = agent.cursor;
          agent.widen = { from: sizes.compact[file.hidden ? "short" : "long"].w, start: now };
        }
        agent.compact = compact;
        if (off) targets[i] = atEdge(agent, box, taken, view);
        else if (part) targets[i] = { ...onComponent(agent, around(part, rings[i].spread), taken, view), anchor: keyOf(part) };
        else targets[i] = atSide(agent, taken, view);
      });
    }

    list.forEach((agent, i) => {
      const target = targets[i];
      const still = instant || reduced || agent.quiet || hidden();
      const moved = agent.place !== null && agent.place !== target.place;
      // In mid-flight too, so that the arrow and name ease from where they are.
      if (moved && !agent.takeOff) {
        const left = agent.flight ? agent.flight.start + agent.flight.ms - now : HOP_MS;
        agent.takeOff = Math.max(MIN_MS, left);
      }
      if (moved) agent.cursorRest = null;
      agent.place = target.place;

      let landing = 0;
      if (still) {
        agent.flight = null;
        agent.takeOff = 0;
        agent.pos = null;
      } else if (agent.takeOff) {
        const velocity = agent.flight?.velocity ?? null;
        const from = agent.pos ?? {
          x: target.pos.x < view.w / 2 ? -16 : view.w,
          y: Math.min(target.pos.y + 60, view.h - 20),
        };
        const distance = Math.hypot(target.pos.x - from.x, target.pos.y - from.y);
        const bend = (agent.view.color % 2 ? -1 : 1) * (0.32 + (agent.view.color % 3) * 0.09);
        const ms = duration(distance, Math.hypot(view.w, view.h), agent.takeOff);
        agent.pos = from;
        agent.flight = { ...takeOff(from, velocity, bend, now, ms), offset: agent.offset, turn: agent.turn, velocity };
        agent.cursorRest = null;
        agent.takeOff = 0;
      }

      let { pos, offset, rotation } = target;
      if (agent.flight) {
        const step = sample(agent.flight, target.pos, now);
        agent.flight.velocity = step.velocity;
        landing = step.landing;
        // The arrow and name change sides on arriving at an edge, and on leaving anywhere else.
        const p = target.place === "edge" ? landing : Math.min(1, (now - agent.flight.start) / MIN_MS);
        const t = step.done ? 1 : p * p * (3 - 2 * p);
        const from = agent.flight.offset;
        pos = step;
        offset = { x: from.x + (offset.x - from.x) * t, y: from.y + (offset.y - from.y) * t };
        rotation = agent.flight.turn + shortest(rotation - agent.flight.turn) * t;
        if (step.done) agent.flight = null;
      } else {
        rotation = agent.turn + shortest(rotation - agent.turn);
      }
      if (agent.flight) agent.cursorRest = null;
      else {
        agent.cursorRest = settle(agent.cursorRest, target.spot, target.anchor, pos, now, still);
        pos = agent.cursorRest.drawn;
      }
      agent.pos = { x: pos.x, y: pos.y };
      agent.offset = offset;
      agent.turn = rotation;
      if (!agent.flight) agent.landedAt ??= now;

      // Writes.
      const { root, arrow, tag, file } = agent.cursor;
      root.dataset.place = agent.flight ? "flying" : target.place;
      root.classList.toggle("compact", agent.compact);
      file.hidden = agent.flight !== null || target.place === "component";
      move(root, pos.x, pos.y);
      // A flight may start at the edge of the window or swing past it: the name stays inside,
      // while the tip goes where it goes.
      const size = sizeOf(agent)[file.hidden ? "short" : "long"];
      let width = size.w;
      if (agent.widen) {
        // A name by the edge of the window grows into it, as the full one would not fit where it was.
        const t = still ? 1 : Math.min(1, (now - agent.widen.start) / SLIDE_MS);
        width = agent.widen.from + (size.w - agent.widen.from) * t * t * (3 - 2 * t);
        if (t === 1) agent.widen = null;
      }
      setStyle(tag, "width", agent.widen ? `${width.toFixed(1)}px` : "");
      move(tag, within(pos.x + offset.x, width, view.w) - pos.x, within(pos.y + offset.y, size.h, view.h) - pos.y);
      setStyle(arrow, "transform", `rotate(${rotation.toFixed(3)}rad)`);

      const { shown, framed, copies } = boxes[i];
      // The frame opens during the last of the flight, so the change shows inside it.
      const open = agent.flight ? landing : 1;
      const end = frameEnd(agent);
      const fade = agent.view.action === "read" ? clamp((end - now) / READ_FADE_MS, 0, 1) : 1;
      const visible = framed && open > 0 && target.place === "component";
      if (!visible) agent.labelRest = null;
      agent.frame.root.hidden = !visible;
      agent.label.hidden = !visible;
      if (visible) {
        place(agent.frame, shown!);
        setStyle(agent.frame.root, "opacity", (open * fade).toFixed(2));
        setStyle(agent.frame.ring, "inset", `${(-RING_GAP * rings[i].inner - 6 * (1 - open)).toFixed(1)}px`);
        agent.frame.root.classList.toggle("outer", rings[i].inner > 0);
        const { box, spot } = labels[i]!;
        agent.labelRest = settle(agent.labelRest, spot, keyOf(shown!), box, now, still);
        const { x, y } = agent.labelRest.drawn;
        move(agent.label, within(x, agent.labelSize.w, view.w), within(y, agent.labelSize.h, view.h));
        setStyle(agent.label, "opacity", (open * fade).toFixed(2));
      }

      const wanted = visible ? copies.length : 0;
      while (agent.copies.length > wanted) agent.copies.pop()!.root.remove();
      while (agent.copies.length < wanted) {
        const copy = makeFrame(agent.view.id, root.style.getPropertyValue("--c"), "copy");
        layer!.frames.prepend(copy.root);
        agent.copies.push(copy);
      }
      agent.copies.forEach((copy, j) => {
        place(copy, copies[j]);
        setStyle(copy.root, "opacity", (open * fade).toFixed(2));
      });
    });
  }

  function place({ root }: Frame, box: Box): void {
    root.hidden = false;
    move(root, box.x, box.y);
    setStyle(root, "width", `${box.w.toFixed(1)}px`);
    setStyle(root, "height", `${box.h.toFixed(1)}px`);
  }

  function tick(): void {
    raf = 0;
    guard(() => {
      // Arrivals of the previous frame, which is on screen by now.
      reportLanded();
      if (!layer) return;
      if (!layer.host.isConnected) {
        document.documentElement.append(layer.host);
        raise();
      }
      layout(performance.now());
      raf = requestAnimationFrame(tick);
    });
  }

  return {
    update(next) {
      latest = next;
      if (failed) {
        for (const { id, seq } of next) report(id, seq);
        return;
      }
      guard(() => {
        const now = performance.now();
        const ids = new Set(next.map(({ id }) => id));
        for (const [id, agent] of agents) if (!ids.has(id)) leave(id, agent);
        const there = new Set<string>();
        for (const view of next) {
          apply(view, now);
          if (agents.get(view.id)!.landedAt !== null) there.add(view.id);
        }
        first = false;
        if (agents.size === 0) {
          // The cursors that are leaving take the layer with them.
          cancelAnimationFrame(raf);
          raf = 0;
          const leaving = layer;
          if (leaving) setTimeout(() => agents.size === 0 && layer === leaving && teardown(), reduced || hidden() ? 0 : EXIT_MS);
          return;
        }
        layout(now);
        // Without animation frames, and for whoever was there already, say it now.
        // Only after the layout, which may have started a flight to a new place.
        for (const [id, agent] of agents) if (hidden() || (there.has(id) && !agent.flight)) report(id, agent.view.seq);
        raf ||= requestAnimationFrame(tick);
      });
    },
    destroy() {
      teardown();
      agents.clear();
    },
  };
}
