// The layer over the app: one cursor per agent and a frame on what it reads or edits.
import type { AgentView } from "../shared/types";
import { duration, type Flight, MAX_MS, type Point, sample, takeOff } from "./engine";
import { type Box, boxOf, edgePoint, firstFree, intersect, isInView } from "./geometry";
import { ARROW, COLORS, HOST_STYLE, STYLES } from "./styles";

type Group = Element[];
type Place = "component" | "edge" | "side";

const READ_MS = 1200;
const READ_FADE_MS = 300;
const EDIT_MS = 2000;
const EXIT_MS = 260;
const MAX_COPIES = 12;
/** Between the frames of agents on the same component. */
const RING_GAP = 6;
/** The server holds a change for 700 ms at most, part of them gone when the event arrives. */
const EDIT_FLIGHT_MS = 500;
/** Moving to the edge or the side and back, when the component scrolls or goes away. */
const HOP_MS = 200;
/** How often to look again, as the page changes, for a file that paints nothing yet. */
const SEARCH_MS = 500;
/** From the tip of a cursor to its name. */
const TAG: Point = { x: 12, y: 14 };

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
  /** Size of the tag with and without the file. */
  short: Size;
  long: Size;
}

interface Frame {
  root: HTMLElement;
  ring: HTMLElement;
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
  rotation: number;
  place: Place | null;
  flight: (Flight & { offset: Point; velocity: Point | null }) | null;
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
}

const hidden = () => document.visibilityState !== "visible";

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
  let layer: { host: HTMLElement; root: HTMLElement; observer: MutationObserver } | null = null;
  let raf = 0;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let first = true;
  let failed = false;
  let pageChanged = false;
  let remeasure = false;
  let searchedAt = 0;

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
  const onUpdate = () =>
    guard(() => {
      const now = performance.now();
      for (const agent of agents.values()) if (agent.view.action === "edit" && now < frameEnd(agent)) agent.updatedAt = now;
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
    const root = element("div", "");
    shadow.append(style, root);
    document.documentElement.append(host);
    host.showPopover?.();

    const observer = new MutationObserver((records) =>
      guard(() => {
        for (const record of records) {
          if (record.type === "attributes") {
            const target = record.target as HTMLDialogElement;
            if (target instanceof HTMLDialogElement && target.open) raise();
          } else if (![...record.addedNodes, ...record.removedNodes].includes(host)) pageChanged = true;
        }
      }),
    );
    observer.observe(document.documentElement, { subtree: true, childList: true, attributeFilter: ["open"] });
    document.addEventListener("toggle", onToggle, true);
    document.addEventListener("visibilitychange", onVisibility);
    addEventListener("resize", onResize);
    import.meta.hot?.on("vite:afterUpdate", onUpdate);
    return (layer = { host, root, observer });
  }

  function teardown(): void {
    cancelAnimationFrame(raf);
    raf = 0;
    timers.forEach(clearTimeout);
    if (!layer) return;
    layer.observer.disconnect();
    layer.host.remove();
    layer = null;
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
    cursor.file.hidden = false;
    cursor.long = { w: cursor.tag.offsetWidth, h: cursor.tag.offsetHeight };
    cursor.file.hidden = true;
    cursor.short = { w: cursor.tag.offsetWidth, h: cursor.tag.offsetHeight };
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
    root.append(arrow, tag);
    const label = element("div", "label", "label", view.id);
    label.style.setProperty("--c", color);
    label.hidden = true;
    const frame = makeFrame(view.id, color, view.action);
    build().root.append(frame.root, label, root);
    const none = { w: 0, h: 0 };
    return {
      view,
      cursor: { root, arrow, tag, type, file, short: none, long: none },
      frame,
      label,
      labelSize: none,
      copies: [],
      groups: [],
      group: null,
      pos: null,
      offset: TAG,
      rotation: 0,
      place: null,
      flight: null,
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
    const { root } = agent.cursor;
    if (reduced || hidden()) return root.remove();
    root.removeAttribute("data-part");
    root.animate?.([{}, { opacity: 0, translate: "34px 46px" }], { duration: EXIT_MS, easing: "ease-out", fill: "forwards" });
    setTimeout(() => root.remove(), EXIT_MS);
  }

  /** The first copy in view, or else the first with a box. */
  function choose(groups: Group[]): Group | null {
    const boxes = groups.map((group) => visibleBox(group));
    const view = { x: 0, y: 0, w: innerWidth, h: innerHeight };
    let index = boxes.findIndex((box) => box && intersect(box, view));
    if (index === -1) index = groups.findIndex((group) => boxOf(group));
    return groups[index] ?? groups[0] ?? null;
  }

  /** Looks for the elements of some agents again, keeping the copy each one had. */
  function searchAgain(list: Agent[]): void {
    const found = new Map<string, Group[]>();
    for (const agent of list) {
      const { file } = agent.view;
      let groups = found.get(file);
      if (!groups) found.set(file, (groups = resolve(file)));
      const index = agent.group ? agent.groups.indexOf(agent.group) : -1;
      const same = groups.find((group) => agent.group?.some((one) => group.includes(one)));
      agent.group = same ?? (index === -1 ? choose(groups) : (groups[index] ?? choose(groups)));
      agent.groups = groups;
    }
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

    if (newFile) {
      const name = fileName(view.file);
      agent.cursor.file.textContent = name;
      agent.label.textContent = name;
      agent.group = null;
      agent.groups = [];
      agent.landedAt = null;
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

  /** What shows of a group: its box, cut by the scrollers it is in. */
  function visibleBox(group: Group): Box | null {
    let box = boxOf(group);
    let list = clippers.get(group[0]);
    if (!list) clippers.set(group[0], (list = clippersOf(group[0])));
    for (const clipper of list) {
      if (!box) break;
      const { x, y, width, height } = clipper.getBoundingClientRect();
      box = intersect(box, { x, y, w: width, h: height });
    }
    return box;
  }

  /** Takes the first free spot among the candidates, or the first one if there is none. */
  function claim(candidates: Box[], taken: Box[], view: Box): number {
    const index = Math.max(0, firstFree(candidates, taken, view));
    taken.push(candidates[index]);
    return index;
  }

  const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

  function labelSpot({ w, h }: Size, on: Box, taken: Box[], view: Box): Box {
    const left = clamp(on.x, 4, view.w - w - 4);
    const above = on.y - h - 4;
    const inside = Math.max(on.y, 0) + 4;
    const candidates: Box[] = [];
    for (const y of [above, above - h - 3, inside, inside + h + 3, above - 2 * (h + 3), inside + 2 * (h + 3)]) {
      for (let column = 0; column < 4; column++) candidates.push({ x: left + column * (w + 4), y, w, h });
    }
    return candidates[claim(candidates, taken, view)];
  }

  function onComponent(agent: Agent, box: Box, taken: Box[], view: Box): Target {
    const { w, h } = agent.cursor.short;
    const x = clamp(Math.min(box.x + box.w - 8, view.w - 4 - TAG.x - w), 4, view.w);
    const y = clamp(box.y + box.h - 6, 4, view.h - TAG.y - h - 4);
    const spots: Box[] = [];
    for (const row of [0, 1, -1, 2, -2, -3, -4, -5]) {
      for (let column = 0; column < 6; column++) {
        spots.push({ x: x - column * (w + TAG.x + 4), y: y + row * (h + TAG.y + 2), w: w + TAG.x, h: h + TAG.y });
      }
    }
    const spot = spots[claim(spots, taken, view)];
    return { place: "component", pos: { x: spot.x, y: spot.y }, offset: TAG, rotation: 0 };
  }

  function atSide(agent: Agent, taken: Box[], view: Box): Target {
    const { w, h } = agent.cursor.long;
    const size = { w: w + TAG.x, h: h + TAG.y };
    const spots: Box[] = [];
    for (const row of [0, 1, 2, 3, -1, -2, -3, -4, 4, 5]) {
      spots.push({ x: view.w - size.w - 8, y: view.h * 0.4 + row * (size.h + 6), ...size });
    }
    const spot = spots[claim(spots, taken, view)];
    return { place: "side", pos: { x: spot.x, y: spot.y }, offset: TAG, rotation: 0 };
  }

  function atEdge(agent: Agent, box: Box, taken: Box[], view: Box): Target {
    const { w, h } = agent.cursor.long;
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
    const used = spots.map((spot) => spot.used);
    const { pos, offset } = spots[claim(used, taken, view)];
    // The arrow of the drawing points at -120 degrees.
    return { place: "edge", pos, offset, rotation: angle + (2 * Math.PI) / 3 };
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
    if (remeasure) {
      remeasure = false;
      list.forEach(measure);
    }

    const view = { x: 0, y: 0, w: document.documentElement.clientWidth, h: document.documentElement.clientHeight };
    const files = new Set<string>();
    const boxes = list.map((agent) => {
      const box = agent.group && boxOf(agent.group);
      const shown = box ? visibleBox(agent.group!) : null;
      const framed = shown !== null && intersect(shown, view) !== null && now < frameEnd(agent);
      let copies: Box[] = [];
      // One agent outlines the other copies of a file.
      if (framed && !files.has(agent.view.file)) {
        files.add(agent.view.file);
        for (const group of agent.groups) {
          if (copies.length === MAX_COPIES) break;
          if (group === agent.group) continue;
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

    const taken: Box[] = [];
    const labels = list.map((agent, i) => {
      const { shown, framed } = boxes[i];
      return framed ? labelSpot(agent.labelSize, around(shown!, rings[i].spread), taken, view) : null;
    });
    const targets = list.map((agent, i) => {
      const { box, shown } = boxes[i];
      if (box && !isInView(box, view.w, view.h)) return atEdge(agent, box, taken, view);
      const part = shown && intersect(shown, view);
      return part ? onComponent(agent, around(part, rings[i].spread), taken, view) : atSide(agent, taken, view);
    });

    list.forEach((agent, i) => {
      const target = targets[i];
      const still = instant || reduced || agent.quiet || hidden();
      if (agent.place !== null && agent.place !== target.place && !agent.takeOff && !agent.flight) agent.takeOff = HOP_MS;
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
        agent.flight = { ...takeOff(from, velocity, bend, now, ms), offset: agent.offset, velocity };
        agent.takeOff = 0;
      }

      let { pos, offset, rotation } = target;
      if (agent.flight) {
        const step = sample(agent.flight, target.pos, now);
        agent.flight.velocity = step.velocity;
        landing = step.landing;
        const t = Math.min(1, (now - agent.flight.start) / agent.flight.ms);
        const from = agent.flight.offset;
        pos = step;
        offset = { x: from.x + (offset.x - from.x) * t, y: from.y + (offset.y - from.y) * t };
        rotation *= landing;
        if (step.done) agent.flight = null;
      }
      agent.pos = { x: pos.x, y: pos.y };
      agent.offset = offset;
      if (!agent.flight) agent.landedAt ??= now;

      // Writes.
      const { root, arrow, tag, file } = agent.cursor;
      root.dataset.place = agent.flight ? "flying" : target.place;
      file.hidden = agent.flight !== null || target.place === "component";
      move(root, pos.x, pos.y);
      move(tag, offset.x, offset.y);
      setStyle(arrow, "transform", `rotate(${rotation.toFixed(3)}rad)`);

      const { shown, framed, copies } = boxes[i];
      // The frame opens during the last of the flight, so the change shows inside it.
      const open = agent.flight ? landing : 1;
      const end = frameEnd(agent);
      const fade = agent.view.action === "read" ? clamp((end - now) / READ_FADE_MS, 0, 1) : 1;
      const visible = framed && open > 0 && target.place === "component";
      agent.frame.root.hidden = !visible;
      agent.label.hidden = !visible;
      if (visible) {
        place(agent.frame, shown!);
        setStyle(agent.frame.root, "opacity", (open * fade).toFixed(2));
        setStyle(agent.frame.ring, "inset", `${(-RING_GAP * rings[i].inner - 6 * (1 - open)).toFixed(1)}px`);
        agent.frame.root.classList.toggle("outer", rings[i].inner > 0);
        move(agent.label, labels[i]!.x, labels[i]!.y);
        setStyle(agent.label, "opacity", (open * fade).toFixed(2));
      }

      const wanted = visible ? copies.length : 0;
      while (agent.copies.length > wanted) agent.copies.pop()!.root.remove();
      while (agent.copies.length < wanted) {
        const copy = makeFrame(agent.view.id, root.style.getPropertyValue("--c"), "copy");
        layer!.root.prepend(copy.root);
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
        const inPlace = new Set<string>();
        for (const view of next) {
          apply(view, now);
          const agent = agents.get(view.id)!;
          if (!agent.flight && !agent.takeOff && agent.landedAt !== null) inPlace.add(view.id);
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
        for (const [id, agent] of agents) if (hidden() || inPlace.has(id)) report(id, agent.view.seq);
        raf ||= requestAnimationFrame(tick);
      });
    },
    destroy() {
      teardown();
      agents.clear();
    },
  };
}
