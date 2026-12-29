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
  _debugSource?: object | null; // React 18
  _debugStack?: object | null; // React 19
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
  above: Visit | null;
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

interface Container {
  node: Node;
  key: string;
}

let containers: Container[] = [];
let observer: MutationObserver | undefined;
let changed = true;
let createdAtScan = -1;

/**
 * Nodes React renders into. The list is kept while no node comes or goes and no element is
 * created, since painting, hydrating or leaving the page takes one of the two.
 */
function findContainers(store: OriginStore): Container[] {
  if (!observer) {
    observer = new MutationObserver(() => {
      changed = true;
    });
    observer.observe(document, { childList: true, subtree: true });
  }
  if (observer.takeRecords().length > 0) changed = true;
  if (!changed && createdAtScan === store.created) return containers;

  containers = [];
  for (const node of [document, ...document.querySelectorAll("*")]) {
    for (const key of Object.keys(node)) {
      if (key.startsWith("__reactContainer$")) containers.push({ node, key });
    }
  }
  changed = false;
  createdAtScan = store.created;
  return containers;
}

function findRoots(store: OriginStore): Fiber[] {
  return findContainers(store).flatMap(({ node, key }) => {
    const container = (node as unknown as Record<string, Fiber | null>)[key];
    if (!container) return []; // Unmounted.
    const current = (container.stateNode as { current?: Fiber } | null)?.current;
    if (typeof current?.tag !== "number") throw new Error("Unknown React internals");
    return [current];
  });
}

/** Visits every shown fiber from the top. Return false to stay out of what is below. */
function walk(store: OriginStore, visit: (visited: Visit) => boolean): void {
  const descend = (parent: Fiber, instance: Fiber, above: Visit | null): void => {
    for (let fiber = parent.child; fiber; fiber = fiber.sibling) {
      if (isHidden(fiber)) continue;
      const props = fiber.memoizedProps;
      const origin = typeof props === "object" && props !== null ? store.props.get(props) : undefined;
      const lost = !origin && ELEMENTS.has(fiber.tag) && parent.tag !== MEMO;
      const visited: Visit = { fiber, origin, lost, instance, above };
      if (visit(visited)) descend(fiber, COMPONENTS.has(fiber.tag) ? fiber : instance, visited);
    }
  };
  for (const root of findRoots(store)) descend(root, root, null);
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

/**
 * Whether a lost element sits between this one and the component that created it, or the
 * root if that component is not above. It could be from the same file, and the real outermost.
 */
function isUnderLost({ fiber, above }: Visit): boolean {
  const owner = fiber._debugOwner;
  let lost = false;
  for (let visited = above; visited; visited = visited.above) {
    if (owner && (visited.fiber === owner || visited.fiber.alternate === owner)) return lost;
    lost ||= visited.lost;
  }
  return lost;
}

/** Whether a lost element still carries something written in the file. */
function isMarked(store: OriginStore, fiber: Fiber, file: string): boolean {
  const { children } = (fiber.memoizedProps ?? {}) as { children?: unknown };
  return [children, fiber._debugSource, fiber._debugStack].some(
    (object) => typeof object === "object" && object !== null && store.marks.get(object)?.has(file),
  );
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
  const matches: Visit[] = [];
  const lost: Visit[] = [];
  walk(store, (visited) => {
    if (visited.origin === file) matches.push(visited);
    else if (visited.lost) lost.push(visited);
    return visited.origin !== file;
  });

  // Any lost element that could be from this file makes the whole answer uncertain.
  const instances = new Set(matches.map(({ instance }) => instance));
  const uncertain =
    matches.some(isUnderLost) ||
    lost.some(({ fiber, instance }) => instances.has(instance) || isMarked(store, fiber, file));
  return uncertain ? [] : group(matches);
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
    const files = new Set<string>();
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
