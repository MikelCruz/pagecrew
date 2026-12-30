import { memoSuspects } from "../shared/memos";
import { type OriginStore, sameOwner, STORE_KEY } from "../shared/origin";
import { COMPONENTS, ELEMENTS, type Fiber, HOSTS, isHidden, MEMO, PROVIDER, SIMPLE_MEMO } from "./fiber";
import { findPainted, type Painted, Received } from "./painted";
import { Code } from "./written";

/** The elements of one appearance of a file on the page. */
export type Group = Element[];

interface Visit {
  fiber: Fiber;
  /** File that wrote the element, if known for certain. */
  origin: string | undefined;
  /** Files that may have written it, when several could. */
  suspects: Set<string> | undefined;
  /** True for elements that reached React without passing through our runtime. */
  lost: boolean;
  /** Closest component above, or the root: tells the appearances of a file apart. */
  instance: Fiber;
  above: Visit | null;
}

let warned = false;

function readTree<T>(read: (store: OriginStore) => T, fallback: T): T {
  try {
    const store = (globalThis as Record<symbol, unknown>)[STORE_KEY] as OriginStore | undefined;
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
let countAtScan = -1;

/**
 * Nodes React renders into. The list is kept while no node comes or goes and no element is
 * created. Hydrating a prebuilt element does neither, so that root waits for the next change.
 */
function findContainers(store: OriginStore): Container[] {
  if (!observer) {
    observer = new MutationObserver(() => {
      changed = true;
    });
    observer.observe(document, { childList: true, subtree: true });
  }
  if (observer.takeRecords().length > 0) changed = true;
  if (!changed && countAtScan === store.count) return containers;

  containers = [];
  for (const node of [document, ...document.querySelectorAll("*")]) {
    for (const key of Object.keys(node)) {
      if (key.startsWith("__reactContainer$")) containers.push({ node, key });
    }
  }
  changed = false;
  countAtScan = store.count;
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
      const same = parent.tag === MEMO; // Already visited as its parent.
      let origin = !same && typeof props === "object" && props !== null ? store.props.get(props) : undefined;
      const suspects =
        origin && fiber.tag === SIMPLE_MEMO
          ? memoSuspects(store, props as object, origin, fiber._debugOwner)
          : undefined;
      if (suspects) origin = undefined;
      const lost = !origin && !same && ELEMENTS.has(fiber.tag);
      const visited: Visit = { fiber, origin, suspects, lost, instance, above };
      if (visit(visited)) descend(fiber, COMPONENTS.has(fiber.tag) ? fiber : instance, visited);
    }
  };
  for (const root of findRoots(store)) descend(root, root, null);
}

/**
 * Whether an element is lost for a file: of unknown origin, or made by another file with
 * createElement, which may be building again one of this file.
 */
function isLostFor(store: OriginStore, { fiber, origin, lost }: Visit, file: string): boolean {
  return lost || (origin !== undefined && origin !== file && store.created.has(fiber.memoizedProps as object));
}

/**
 * Whether the outermost element could be a lost one above this match.
 *
 * Up to the component that created the match, or the root if it is not above, any lost element
 * could. Further up, only one that carries something the file passed as a prop: if it is a
 * render function, the match may be what it returned.
 */
function isUnderLost(store: OriginStore, { fiber, above }: Visit, file: string): boolean {
  const owner = fiber._debugOwner;
  let inside = true;
  for (let visited = above; visited; visited = visited.above) {
    if (owner && sameOwner(visited.fiber, owner)) inside = false;
    if (isLostFor(store, visited, file) && (inside || carriesValue(store, visited.fiber, file))) return true;
  }
  return false;
}

function carriesValue(store: OriginStore, fiber: Fiber, file: string): boolean {
  return Object.values(fiber.memoizedProps ?? {}).some(
    (value) => (typeof value === "function" || typeof value === "object") && value && store.values.get(value) === file,
  );
}

/** Whether a lost element still carries something written in the file. */
function isMarked(store: OriginStore, fiber: Fiber, file: string): boolean {
  const { children } = (fiber.memoizedProps ?? {}) as { children?: unknown };
  return [children, fiber._debugSource, fiber._debugStack].some(
    (object) => typeof object === "object" && object !== null && store.marks.get(object)?.has(file),
  );
}

interface Match extends Visit {
  painted: Painted | undefined;
}

function group(matches: Match[]): Group[] {
  const groups = new Map<Fiber, Group>();
  for (const { painted, instance } of matches) {
    if (!painted || painted.elements.length === 0) continue;
    const existing = groups.get(instance);
    if (existing) existing.push(...painted.elements);
    else groups.set(instance, [...painted.elements]);
  }
  return [...groups.values()];
}

function resolveAbsolute(store: OriginStore, file: string, isLastTry = false): Group[] {
  if ([...store.hidden].some((id) => id === file || id.startsWith(`${file}?`))) return [];
  const matches: Match[] = [];
  const received = new Received(isLastTry ? 0 : undefined);
  const code = new Code(store);
  const lost: Visit[] = [];
  /** What is below a match, where only the content its component received is left to search. */
  const covered = new Map<Visit, Match>();
  walk(store, (visited) => {
    const { fiber, origin, above } = visited;
    const match = above ? covered.get(above) : undefined;
    if (match && !match.painted?.received.has(fiber)) {
      covered.set(visited, match);
      return !HOSTS.has(fiber.tag);
    }
    if (origin === file && fiber.tag !== PROVIDER) {
      const found: Match = { ...visited, painted: findPainted(store, fiber, file, received, code) };
      matches.push(found);
      covered.set(visited, found);
      return found.painted !== undefined && found.painted.received.size > 0;
    }
    if (isLostFor(store, visited, file)) lost.push(visited);
    return true;
  });

  // Trust no search then, or the answer would depend on which ones came first.
  if (received.exceeded && !isLastTry) return resolveAbsolute(store, file, true);

  // Any lost element that could be from this file makes the whole answer uncertain.
  const instances = new Set(matches.map(({ instance }) => instance));
  const uncertain =
    matches.some((match) => !match.painted || isUnderLost(store, match, file)) ||
    lost.some(
      ({ fiber, instance, suspects }) =>
        instances.has(instance) || suspects?.has(file) || isMarked(store, fiber, file),
    );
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
