// What an element of a file paints, without what its component only received.
import { sameProps } from "../shared/memos";
import { type OriginStore, sameOwner } from "../shared/origin";
import { COMPONENTS, ELEMENTS, type Fiber, HOSTS, isHidden, MEMO, SIMPLE_MEMO } from "./fiber";
import { asElement, type GivenElement, read, valuesOf } from "./values";
import type { Code } from "./written";

export interface Painted {
  elements: Element[];
  /** Content the component had received, left out. */
  received: Set<Fiber>;
}

/** Everything inside the props of a component. */
interface Given {
  elements: GivenElement[];
  props: Set<object>;
  /** Types of the elements, and names of the components among them: a clone has the same. */
  types: Set<unknown>;
  functions: unknown[];
  /** Elements by what their props hold, once needed: a memo may keep props equal to these. */
  byContent?: Map<string, GivenElement[]>;
  /** Numbers for the objects in those props. */
  ids?: Map<unknown, number>;
  /** False when there was too much to look through. */
  complete: boolean;
}

/** Values to look at to resolve one file: each row of a list may hold all the data of the page. */
const LIMIT = 100_000;

/** What the components of the page received, while a file is being resolved. */
export class Received {
  readonly #found = new Map<object | undefined, Given>();
  #left: number;

  constructor(limit = LIMIT) {
    this.#left = limit;
  }

  /** Whether the limit was reached, so which searches are complete depends on their order. */
  get exceeded(): boolean {
    return this.#left < 0;
  }

  /** Each props object is searched once: many elements can have the same creator. */
  of(props: object | undefined): Given {
    let given = this.#found.get(props);
    if (!given) this.#found.set(props, (given = this.#search(props)));
    return given;
  }

  #search(props: object | undefined): Given {
    const given: Given = { elements: [], props: new Set(), types: new Set(), functions: [], complete: true };
    if (!props) return given;
    const seen = new Set<unknown>();
    const pending = [valuesOf(props)];
    for (let values = pending.at(-1); values; values = pending.at(-1)) {
      let next: IteratorResult<unknown, void>;
      try {
        next = values.next();
      } catch {
        next = { done: true, value: undefined }; // A revoked proxy.
      }
      if (next.done) {
        pending.pop();
        continue;
      }
      this.#left -= 1;
      if (this.#left < 0) {
        given.complete = false;
        return given;
      }
      const { value } = next;
      if (typeof value === "function") given.functions.push(value);
      if (typeof value !== "object" || value === null || seen.has(value)) continue;
      seen.add(value);
      const element = asElement(value);
      if (element) {
        given.elements.push(element);
        given.props.add(element.props);
        given.types.add(element.type);
        if (typeof element.type !== "string") given.types.add(nameOf(element.type));
      }
      pending.push(valuesOf(element?.props ?? value));
    }
    return given;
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
  if (typeof type === "function") return read(type, "displayName") || read(type, "name");
  if (typeof type !== "object" || type === null) return undefined;
  return nameOf(read(type, "type") ?? read(type, "render"));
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

/**
 * The outermost DOM elements an element of a file paints. Undefined when some of them could
 * be content that the component creating it had received, and nothing proves it.
 */
export function findPainted(store: OriginStore, match: Fiber, file: string, received: Received, code: Code): Painted | undefined {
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
      if (owner || !given().complete) return "unknown";
    }

    const origin = store.props.get(props);
    if (origin === file) return "own";
    if (origin !== undefined) {
      // Written elsewhere, so it needs proof: it is the work of the component that made it, or of
      // one around that passed it, or passed a function that makes it.
      const around = byCreator ? [] : maker ? above.slice(0, above.indexOf(maker) + 1) : above;
      const showers = [creator as Fiber | null, ...around].filter((shower) => shower !== null);
      if (showers.some(({ type }) => code.holds(type, props))) return "own";
      if (!showers.some(({ type }) => code.reaches([type], props))) return "unknown";
      // Unless a function that was received makes it too.
      const { functions, complete } = given();
      return complete && !code.reaches(functions, props) ? "own" : "unknown";
    }

    // From a library, a clone, or createElement in a file that is not transformed.
    if (byCreator || !given().complete || looksReceived(given(), fiber)) return "unknown";
    const shower = maker ?? above.at(-1);
    if (!shower || !code.isFromApp(shower.type)) return "own";
    // An app component made it by calling somebody else, or cloned what the file put inside it.
    const like = received.of(shower.memoizedProps ?? undefined).elements.filter(({ type }) => type === fiber.type || type === fiber.elementType);
    return like.length > 0 && like.every((element) => store.props.get(element.props) === file) ? "own" : "unknown";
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
