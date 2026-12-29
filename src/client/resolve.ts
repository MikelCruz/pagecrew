import type { OriginStore } from "../plugin/origin";

/** The elements of one appearance of a file on the page. */
export type Group = Element[];

/** The few fields of React's internal tree this module relies on, same in React 18 and 19. */
interface Fiber {
  tag: number;
  type: unknown;
  memoizedProps: unknown;
  memoizedState: unknown;
  stateNode: unknown;
  child: Fiber | null;
  sibling: Fiber | null;
  alternate: Fiber | null;
  _debugOwner?: Fiber | null;
}

// React's work tags.
const HOSTS = new Set([5, 26, 27]); // plain, hoistable and singleton DOM elements
const COMPONENTS = new Set([0, 1, 2, 11, 14, 15]); // functions, classes, forwardRef, memo
const MEMO = 14; // its child fiber is the same element again
const OFFSCREEN = 22; // Suspense content; it has state while hidden
// Fibers made from an element and holding its props. The rest are fragments, text and internals.
const ELEMENTS = new Set([...HOSTS, ...COMPONENTS, 8, 9, 10, 12, 13, 16]);

interface Visit {
  fiber: Fiber;
  /** File that wrote the element, if known. */
  origin: string | undefined;
  /** True for elements that reached React without passing through our JSX runtime. */
  lost: boolean;
  /** Closest component above, or the root: tells the appearances of a file apart. */
  instance: Fiber;
  /** Lost elements above this one. */
  lostAbove: readonly Fiber[];
}

let warned = false;

function readTree<T>(read: (store: OriginStore) => T, fallback: T): T {
  try {
    const store = (globalThis as Record<symbol, unknown>)[Symbol.for("pagecrew.origin")] as OriginStore | undefined;
    return store ? read(store) : fallback;
  } catch (error) {
    if (!warned) console.warn("[pagecrew] Could not read the React tree, so no frames will be shown.", error);
    warned = true;
    return fallback;
  }
}

/** Current root fibers of the page. Scanned every time because a root can mount at any moment. */
function findRoots(): Fiber[] {
  const roots: Fiber[] = [];
  for (const node of [document, ...document.querySelectorAll("*")]) {
    for (const key of Object.keys(node)) {
      if (!key.startsWith("__reactContainer$")) continue;
      const container = (node as unknown as Record<string, Fiber | null>)[key];
      if (!container) continue; // Unmounted.
      const current = (container.stateNode as { current?: Fiber } | null)?.current;
      if (typeof current?.tag !== "number") throw new Error("Unknown React internals");
      roots.push(current);
    }
  }
  return roots;
}

/** Visits every shown fiber from the top. Return false to stay out of what is below. */
function walk(store: OriginStore, visit: (visited: Visit) => boolean): void {
  const descend = (parent: Fiber, instance: Fiber, lostAbove: readonly Fiber[]): void => {
    for (let fiber = parent.child; fiber; fiber = fiber.sibling) {
      if (isHidden(fiber)) continue;
      const props = fiber.memoizedProps;
      const origin = typeof props === "object" && props !== null ? store.props.get(props) : undefined;
      const lost = !origin && ELEMENTS.has(fiber.tag) && parent.tag !== MEMO;
      if (!visit({ fiber, origin, lost, instance, lostAbove })) continue;
      descend(fiber, COMPONENTS.has(fiber.tag) ? fiber : instance, lost ? [...lostAbove, fiber] : lostAbove);
    }
  };
  for (const root of findRoots()) descend(root, root, []);
}

function isHidden(fiber: Fiber): boolean {
  return fiber.tag === OFFSCREEN && fiber.memoizedState !== null;
}

function outermostElements(fiber: Fiber): Group {
  if (HOSTS.has(fiber.tag)) return fiber.stateNode ? [fiber.stateNode as Element] : [];
  const elements: Group = [];
  if (isHidden(fiber)) return elements;
  for (let child = fiber.child; child; child = child.sibling) elements.push(...outermostElements(child));
  return elements;
}

/** Whether both elements were created in the same render of the same component. */
function sameCreator(a: Fiber, b: Fiber): boolean {
  const one = a._debugOwner ?? null;
  const other = b._debugOwner ?? null;
  return one === other || (one !== null && one.alternate === other);
}

function group(matches: Visit[]): Group[] {
  const groups = new Map<Fiber, Group>();
  for (const { fiber, instance } of matches) {
    const elements = outermostElements(fiber);
    if (elements.length === 0) continue;
    const existing = groups.get(instance);
    if (existing) existing.push(...elements);
    else groups.set(instance, elements);
  }
  return [...groups.values()];
}

function resolveAbsolute(store: OriginStore, file: string): Group[] {
  const creators = store.defs.get(file);
  const matches: Visit[] = [];
  const lost: Visit[] = [];
  let certain = true;

  walk(store, (visited) => {
    const { fiber, origin, lostAbove } = visited;
    if (origin === file) {
      // Something around it was written in the same place, so this is not the outermost.
      if (lostAbove.some((above) => sameCreator(above, fiber))) certain = false;
      matches.push(visited);
      return false;
    }
    if (visited.lost && creators?.has(fiber._debugOwner?.type)) lost.push(visited);
    return true;
  });

  // Part of what the file paints has lost its origin: the frame would fall short.
  if (matches.length > 0) return certain && lost.length === 0 ? group(matches) : [];

  // Second attempt: elements with no origin, created by components of this file alone.
  const outermost = lost.filter(({ lostAbove }) => !lost.some(({ fiber }) => lostAbove.includes(fiber)));
  const shared = outermost.some(({ fiber }) =>
    [...store.defs].some(([other, components]) => other !== file && components.has(fiber._debugOwner?.type)),
  );
  return shared ? [] : group(outermost);
}

function toAbsolute(root: string, file: string): string {
  const parts = root.split("/");
  for (const part of file.replaceAll("\\", "/").split("/")) {
    if (part === "..") parts.pop();
    else if (part !== "." && part !== "") parts.push(part);
  }
  return parts.join("/");
}

/**
 * Finds what a file paints: the outermost elements written in it, one group per appearance.
 * Takes a path relative to the Vite root. Returns [] when nothing shows or it is not certain.
 */
export function resolveFile(file: string): Group[] {
  return readTree((store) => resolveAbsolute(store, toAbsolute(store.root, file)), []);
}

/** Files under the Vite root that `resolveFile` can place on the page, relative to it. */
export function listRenderedFiles(): string[] {
  return readTree((store) => {
    const prefix = `${store.root.replace(/\/$/, "")}/`;
    const files = new Set<string>(store.defs.keys());
    walk(store, ({ origin }) => {
      if (origin) files.add(origin);
      return true;
    });
    return [...files]
      .filter((file) => file.startsWith(prefix) && !file.includes("/node_modules/"))
      .filter((file) => resolveAbsolute(store, file).length > 0)
      .map((file) => file.slice(prefix.length))
      .sort();
  }, []);
}
