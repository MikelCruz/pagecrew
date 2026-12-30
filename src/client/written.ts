// Which elements a component wrote itself: those in its own code and in what that code uses.
import { fingerprint, sitesIn } from "../shared/definitions";
import type { OriginStore } from "../shared/origin";
import { asElement, read, valuesOf } from "./values";

interface Definition {
  print: string;
  sites: Set<string>;
}

const definitions = new WeakMap<object, Definition>();

/** The code of a component, also inside `memo` or `forwardRef`. */
function definitionOf(type: unknown): Definition | undefined {
  if (typeof type === "object" && type !== null) return definitionOf(read(type, "type") ?? read(type, "render"));
  if (typeof type !== "function") return undefined;
  let definition = definitions.get(type);
  if (!definition) {
    const code = Function.prototype.toString.call(type);
    definitions.set(type, (definition = { print: fingerprint(code), sites: sitesIn(code) }));
  }
  return definition;
}

/** Elements a function can make or show without being given anything. */
interface Reach {
  /** Positions, by file. */
  sites: Map<string, Set<string>>;
  /** Props of imported elements. */
  props: Set<object>;
}

/** The code of the page, as it is while a file is being resolved. */
export class Code {
  readonly #store: OriginStore;
  readonly #reaches = new Map<unknown, Reach>();

  constructor(store: OriginStore) {
    this.#store = store;
  }

  /** Whether a component is from an app file, where every element of its own has a known origin. */
  isFromApp(type: unknown): boolean {
    const definition = definitionOf(type);
    return definition !== undefined && this.#store.definitions.has(definition.print);
  }

  /** Whether an element is inside the code of a component. */
  holds(type: unknown, props: object): boolean {
    const definition = definitionOf(type);
    const site = this.#store.sites.get(props);
    const origin = this.#store.props.get(props);
    if (!definition || site === undefined || origin === undefined) return false;
    return definition.sites.has(site) && this.#store.definitions.get(definition.print)?.has(origin) === true;
  }

  /** Whether an element is one that some of these functions show, or is written in what they use. */
  reaches(functions: unknown[], props: object): boolean {
    const { sites, props: shown } = this.#reachOf(functions);
    if (shown.has(props)) return true;
    const site = this.#store.sites.get(props);
    return site !== undefined && sites.get(this.#store.props.get(props) ?? "")?.has(site) === true;
  }

  #reachOf(functions: unknown[]): Reach {
    const key = functions.length === 1 ? functions[0] : functions;
    let reach = this.#reaches.get(key);
    if (reach) return reach;
    this.#reaches.set(key, (reach = { sites: new Map(), props: new Set() }));
    const { sites, props } = reach;
    const add = (file: string, found: Iterable<string>) => {
      const known = sites.get(file);
      if (known) for (const site of found) known.add(site);
      else sites.set(file, new Set(found));
    };

    const seen = new Set<unknown>();
    const pending = [...functions];
    while (pending.length > 0) {
      const value = pending.pop();
      const definition = seen.has(value) ? undefined : definitionOf(value);
      seen.add(value);
      if (!definition) continue;
      for (const [file, { uses, parts, readImport }] of this.#store.definitions.get(definition.print) ?? []) {
        add(file, definition.sites);
        const names = [...uses];
        const done = new Set<string>();
        for (let name = names.pop(); name !== undefined; name = names.pop()) {
          if (done.has(name)) continue;
          done.add(name);
          if (Object.hasOwn(parts, name)) {
            add(file, parts[name].sites);
            names.push(...parts[name].uses);
            continue;
          }
          for (const imported of valuesAt(readImport, name)) {
            const element = typeof imported === "object" && imported !== null && asElement(imported);
            if (element) props.add(element.props);
            else if (typeof imported === "function") pending.push(imported);
          }
        }
      }
    }
    return reach;
  }
}

/** Values to look at for one path. Past it, nothing is proof. */
const LIMIT = 1000;

/**
 * The values along a path such as `ui.row`, which starts at an import. In `icons.*` they are all
 * those in the map or list, as only running the code would tell which one it takes.
 */
function valuesAt(readImport: (name: string) => unknown, path: string): unknown[] {
  const [first, ...rest] = path.split(".");
  const found = [readImport(first)];
  let last = found;
  for (const name of rest) {
    const next: unknown[] = [];
    for (const value of last) {
      if ((typeof value !== "object" && typeof value !== "function") || value === null) continue;
      if (name !== "*") next.push(read(value, name));
      else if (typeof value === "object" && !asElement(value)) {
        try {
          for (const item of valuesOf(value)) {
            next.push(item);
            if (found.length + next.length > LIMIT) return [];
          }
        } catch {
          return []; // A revoked proxy.
        }
      }
    }
    found.push(...next);
    last = next;
  }
  return found;
}
