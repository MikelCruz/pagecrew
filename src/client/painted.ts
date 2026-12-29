// What an element of a file paints, without what its component only received.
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
  /** Those it could call to paint, so neither event handlers nor what is inside elements. */
  functions: Set<unknown>;
  /** False when there was too much data to look through. */
  complete: boolean;
}

/** Objects of plain data to look into, so a table that gets all its rows stays cheap. */
const LIMIT = 1000;

function isGivenElement(value: object): value is GivenElement {
  const { $$typeof, props } = value as { $$typeof?: unknown; props?: unknown };
  return typeof $$typeof === "symbol" && typeof props === "object" && props !== null;
}

const HANDLER = /^(on|set|handle)[A-Z]/;

/** What an object holds, without running its getters. */
function valuesOf(value: object): Iterable<unknown> {
  if (value instanceof Map) return value.values();
  if (value instanceof Set) return value;
  if (Object.getPrototypeOf(value) !== Object.prototype) return [];
  return Object.entries(Object.getOwnPropertyDescriptors(value))
    .filter(([name, property]) => typeof property.value !== "function" || !HANDLER.test(name))
    .map(([, property]) => property.value);
}

function findGiven(received: object | undefined): Given {
  const given: Given = { elements: [], props: new Set(), functions: new Set(), complete: true };
  const seen = new Set<unknown>();
  let data = 0;
  let level: Iterable<unknown> = received ? valuesOf(received) : [];
  let isInElement = false; // Elements come last: what is outside of them is searched first.
  let inElements: unknown[] = [];
  while (true) {
    const next: unknown[] = [];
    for (const value of level) {
      if (typeof value === "function" && !isInElement) given.functions.add(value);
      if (typeof value !== "object" || value === null || seen.has(value)) continue;
      seen.add(value);
      try {
        let values: Iterable<unknown> = [];
        if (Array.isArray(value)) {
          values = value;
        } else if (isGivenElement(value)) {
          given.elements.push(value);
          given.props.add(value.props);
          inElements.push(...Object.values(value.props));
        } else if (data < LIMIT) {
          data += 1;
          values = valuesOf(value);
        } else {
          given.complete = false;
        }
        for (const inner of values) next.push(inner);
      } catch {
        given.complete = false; // For example, a revoked proxy.
      }
    }
    level = next;
    if (next.length > 0) continue;
    if (inElements.length === 0) return given;
    isInElement = true;
    level = inElements;
    inElements = [];
  }
}

/** Name of a component, which a hot update keeps while it replaces the function. */
function nameOf(type: unknown): unknown {
  if (typeof type === "function") return (type as { displayName?: string }).displayName || type.name;
  if (typeof type !== "object" || type === null) return undefined;
  const { type: inner, render } = type as { type?: unknown; render?: unknown };
  return nameOf(inner ?? render);
}

function mayBeOfType(fiber: Fiber, type: unknown): boolean {
  if (typeof type === "string" || typeof fiber.type === "string") return fiber.type === type;
  return fiber.type === type || fiber.elementType === type || nameOf(fiber.elementType) === nameOf(type);
}

/**
 * The outermost DOM elements an element of a file paints. Undefined when some of them could
 * be content that the component creating it had received, and nothing proves it.
 */
export function findPainted(store: OriginStore, match: Fiber, file: string): Painted | undefined {
  const painted: Painted = { elements: [], received: new Set() };
  const creator = match._debugOwner ?? null;
  let found: Given | undefined;
  const given = () => (found ??= findGiven(store.received.get(match.memoizedProps as object)));

  /** Whether the element gets a function its creator received, and may paint what it returns. */
  const passesFunction = () => {
    if (given().functions.size === 0) return false;
    const passed = findGiven(match.memoizedProps as object).functions;
    return [...given().functions].some((value) => passed.has(value));
  };

  const judge = (fiber: Fiber, above: Fiber[]): "own" | "received" | "unknown" => {
    const props = fiber.memoizedProps;
    if (typeof props !== "object" || props === null) return "own";
    const owner = fiber._debugOwner ?? null;
    const byCreator = owner !== null && sameOwner(owner, creator);
    const isInner = owner !== null && above.some((component) => sameOwner(component, owner));

    if (!byCreator && !isInner) {
      if (given().props.has(props)) return "received";
      // A memo that skips its render keeps the props of an earlier element.
      const isKept =
        fiber.tag === SIMPLE_MEMO &&
        given().elements.some(
          (element) =>
            sameOwner(element._owner, owner) && mayBeOfType(fiber, element.type) && sameProps(element.props, props),
        );
      if (isKept) return owner ? "received" : "unknown";
      // From another component, but not in these props: kept from earlier ones, or from a context.
      if (owner) return "unknown";
    }

    // It could be a copy of something received.
    const origin = store.props.get(props);
    const isLost = origin === undefined || (origin !== file && store.created.has(props));
    if (isLost && (!given().complete || given().elements.some(({ type }) => mayBeOfType(fiber, type)))) return "unknown";
    // Or what a received function returned.
    if (origin !== undefined && origin !== file) {
      const { functions, complete } = given();
      if (byCreator && (functions.size > 0 || !complete)) return "unknown";
      if ([...functions].some((value) => store.values.get(value as object) === origin)) return "unknown";
      if (passesFunction()) return "unknown";
    }
    return "own";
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
