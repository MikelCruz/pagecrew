// What an element of a file paints, without what its component only received.
import { fingerprint, sitesIn } from "../shared/definitions";
import { sameProps } from "../shared/memos";
import { type OriginStore, type Owner, sameOwner } from "../shared/origin";
import { COMPONENTS, ELEMENTS, type Fiber, HOSTS, isHidden, MEMO, SIMPLE_MEMO } from "./fiber";

export interface Painted {
  elements: Element[];
  /** Content the component had received, left out. */
  received: Set<Fiber>;
}

interface GivenElement {
  type: unknown;
  props: object;
  _owner?: Owner | null;
}

/** Everything inside the props of a component. */
interface Given {
  elements: GivenElement[];
  props: Set<object>;
  /** Types of the elements, and names of the components among them. */
  types: Set<unknown>;
  /** Elements by what their props hold, once needed. */
  byContent?: Map<string, GivenElement[]>;
  /** Numbers for the objects in those props. */
  ids?: Map<unknown, number>;
  /** Whether it holds something the component could call to paint, or that cannot be searched. */
  canPaint: boolean;
  /** False when there was too much to look through. */
  complete: boolean;
}

/** Values to look at in one search of the page. */
const LIMIT = 200_000;

/** What the components of the page received, while a file is being resolved. */
export class Received {
  readonly #found = new Map<object | undefined, Given>();
  #left = LIMIT;

  /** Each props object is searched once: many elements can have the same creator. */
  of(props: object | undefined): Given {
    let given = this.#found.get(props);
    if (!given) this.#found.set(props, (given = this.#search(props)));
    return given;
  }

  #search(props: object | undefined): Given {
    const given: Given = { elements: [], props: new Set(), types: new Set(), canPaint: false, complete: true };
    const seen = new Set<unknown>();
    const inElements: unknown[] = [];

    const look = (values: Iterable<unknown>, isInElement: boolean): void => {
      const pending = [values];
      for (let values = pending.pop(); values; values = pending.pop()) {
        for (const value of values) {
          this.#left -= 1;
          if (this.#left < 0) {
            given.complete = false;
            given.canPaint = true;
            return;
          }
          // The component cannot get at what is inside an element, as a rule.
          if (typeof value === "function" && !isInElement) given.canPaint = true;
          if (typeof value !== "object" || value === null || seen.has(value)) continue;
          seen.add(value);
          const element = asElement(value);
          if (element) {
            given.elements.push(element);
            given.props.add(element.props);
            given.types.add(element.type);
            if (typeof element.type !== "string") given.types.add(nameOf(element.type));
            inElements.push(...Object.values(element.props));
            continue;
          }
          const inner = valuesOf(value);
          if (inner) pending.push(inner);
          else if (!isInElement) given.canPaint = true;
        }
      }
    };
    if (props) look(Object.values(props), false);
    // Last, so what is also outside of an element counts as such.
    while (inElements.length > 0) look(inElements.splice(0), true);
    return given;
  }
}

/** Reads a property of an object of the app, without running its getters. */
const read = (value: object, name: string): unknown => Object.getOwnPropertyDescriptor(value, name)?.value;

function asElement(value: object): GivenElement | undefined {
  try {
    const props = read(value, "props");
    if (typeof read(value, "$$typeof") !== "symbol" || typeof props !== "object" || props === null) return undefined;
    return { type: read(value, "type"), props, _owner: read(value, "_owner") as Owner | null };
  } catch {
    return undefined; // For example, a revoked proxy.
  }
}

/** What an object holds, or undefined if only running code of the app would tell. */
function valuesOf(value: object): Iterable<unknown> | undefined {
  try {
    if (Array.isArray(value) || value instanceof Set) return [...value];
    if (value instanceof Map) return [...value.values()];
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return undefined;
    const properties = Object.values(Object.getOwnPropertyDescriptors(value));
    return properties.some(({ get }) => get) ? undefined : properties.map((property) => property.value);
  } catch {
    return undefined;
  }
}

/** Equal for props that `memo` takes as the same. */
function contentOf(props: object, ids: Map<unknown, number>): string {
  const entries = Object.entries(props).map(([name, value]) => {
    if ((typeof value !== "object" && typeof value !== "function") || value === null) return `${name}=${String(value)}`;
    if (!ids.has(value)) ids.set(value, ids.size);
    return `${name}#${ids.get(value)}`;
  });
  return entries.sort().join("\n");
}

/** Name of a component, which a hot update keeps while it replaces the function. */
function nameOf(type: unknown): unknown {
  if (typeof type === "function") return (type as { displayName?: string }).displayName || type.name;
  if (typeof type !== "object" || type === null) return undefined;
  const { type: inner, render } = type as { type?: unknown; render?: unknown };
  return nameOf(inner ?? render);
}

/** Whether an element could be a copy of one of those received. */
const looksReceived = ({ types }: Given, { type, elementType }: Fiber): boolean =>
  types.has(type) || (typeof type !== "string" && (types.has(elementType) || types.has(nameOf(elementType))));

/** Whether a `memo` that skipped its render is one of those received, with the props of an earlier one. */
function isKept(given: Given, { type, elementType, memoizedProps, _debugOwner }: Fiber): boolean {
  const ids = (given.ids ??= new Map());
  if (!given.byContent) {
    given.byContent = new Map();
    for (const element of given.elements) {
      if (typeof element.type === "string") continue;
      const content = contentOf(element.props, ids);
      const same = given.byContent.get(content);
      if (same) same.push(element);
      else given.byContent.set(content, [element]);
    }
  }
  return (given.byContent.get(contentOf(memoizedProps as object, ids)) ?? []).some(
    (element) =>
      sameOwner(element._owner, _debugOwner) &&
      (element.type === type || element.type === elementType || nameOf(element.type) === nameOf(elementType)) &&
      sameProps(element.props, memoizedProps as object),
  );
}

interface Definition {
  print: string;
  sites: Set<string>;
}

const definitions = new WeakMap<object, Definition>();

/** The code of a component, also inside `memo` or `forwardRef`. */
function definitionOf(type: unknown): Definition | undefined {
  if (typeof type === "object" && type !== null) {
    const { type: inner, render } = type as { type?: unknown; render?: unknown };
    return definitionOf(inner ?? render);
  }
  if (typeof type !== "function") return undefined;
  let definition = definitions.get(type);
  if (!definition) {
    const code = Function.prototype.toString.call(type);
    definitions.set(type, (definition = { print: fingerprint(code), sites: sitesIn(code) }));
  }
  return definition;
}

/** Whether the code of an element is inside the code of a component. */
function isWrittenIn(store: OriginStore, component: Fiber, props: object, origin: string): boolean {
  const definition = definitionOf(component.type);
  const holdsCalls = definition && store.definitions.get(definition.print)?.get(origin);
  if (!definition || holdsCalls === undefined) return false;
  const site = store.sites.get(props);
  return site === undefined ? holdsCalls : definition.sites.has(site);
}

/** Whether a component is from an app file, where every element of its own has a known origin. */
function isFromApp(store: OriginStore, component: Fiber): boolean {
  const definition = definitionOf(component.type);
  return definition !== undefined && store.definitions.has(definition.print);
}

/**
 * The outermost DOM elements an element of a file paints. Undefined when some of them could
 * be content that the component creating it had received, and nothing proves it.
 */
export function findPainted(store: OriginStore, match: Fiber, file: string, received: Received): Painted | undefined {
  const painted: Painted = { elements: [], received: new Set() };
  const creator = match._debugOwner ?? null;
  const given = () => received.of(store.received.get(match.memoizedProps as object));

  const judge = (fiber: Fiber, above: Fiber[]): "own" | "received" | "unknown" => {
    const props = fiber.memoizedProps;
    if (typeof props !== "object" || props === null) return "own";
    const owner = fiber._debugOwner ?? null;
    const byCreator = owner !== null && sameOwner(owner, creator);
    const maker = owner && above.find((component) => sameOwner(component, owner));

    if (!byCreator && !maker) {
      if (given().props.has(props)) return "received";
      // A memo that skips its render keeps the props of an earlier element.
      if (fiber.tag === SIMPLE_MEMO && isKept(given(), fiber)) return owner ? "received" : "unknown";
      // From another component, but not in these props: kept from earlier ones, or from a context.
      if (owner) return "unknown";
    }

    const origin = store.props.get(props);
    if (origin === file) return "own";
    if (origin !== undefined && maker && isWrittenIn(store, maker, props, origin)) return "own";
    // It could be a copy of something received.
    const isLost = origin === undefined || store.created.has(props);
    if (isLost && (!given().complete || looksReceived(given(), fiber))) return "unknown";
    // Or what a received function returned. Elements of a library have no origin, so they get
    // the benefit of the doubt; those of an app component would have one.
    const isForeign = origin !== undefined || byCreator || (maker && isFromApp(store, maker));
    return isForeign && given().canPaint ? "unknown" : "own";
  };

  /** Returns false when the answer is not certain. */
  const descend = (fiber: Fiber, above: Fiber[], isSame: boolean): boolean => {
    if (isHidden(fiber)) return true;
    if (fiber !== match && !isSame && ELEMENTS.has(fiber.tag)) {
      const verdict = judge(fiber, above);
      if (verdict === "unknown") return false;
      if (verdict === "received") {
        painted.received.add(fiber);
        return true;
      }
    }
    if (HOSTS.has(fiber.tag)) {
      if (fiber.stateNode) painted.elements.push(fiber.stateNode as Element);
      return true;
    }
    const inside = COMPONENTS.has(fiber.tag) ? [...above, fiber] : above;
    for (let child = fiber.child; child; child = child.sibling) {
      if (!descend(child, inside, fiber.tag === MEMO)) return false;
    }
    return true;
  };
  return descend(match, [], false) ? painted : undefined;
}
