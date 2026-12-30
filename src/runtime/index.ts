// Runs in the app instead of `react/jsx-dev-runtime`: creates the same elements and notes,
// outside of them, which file each one comes from.
import { Fragment, jsxDEV as createJsx } from "react/jsx-dev-runtime";
import { siteOf } from "../shared/definitions";
import { rememberMemo } from "../shared/memos";
import { type OriginStore, type Owner, type Part, STORE_KEY } from "../shared/origin";

export interface ReactElement {
  type: unknown;
  props: Record<string, unknown>;
  _owner?: Owner | null;
  _source?: object | null; // React 18
  _debugStack?: object | null; // React 19
}

/** Replaced by the plugin when it serves this file. */
declare const __PAGECREW_ROOT__: string;

const MEMO = Symbol.for("react.memo");
const LAZY = Symbol.for("react.lazy");
const SHARED: ReadonlySet<string> = new Set();

const store = ((globalThis as Record<symbol, unknown>)[STORE_KEY] ??= {
  root: __PAGECREW_ROOT__,
  props: new WeakMap(),
  created: new WeakSet(),
  marks: new WeakMap(),
  values: new WeakMap(),
  owners: new WeakMap(),
  memos: new WeakMap(),
  received: new WeakMap(),
  sites: new WeakMap(),
  definitions: new Map(),
  hidden: new Set(),
  count: 0,
} satisfies OriginStore) as OriginStore;

const isObject = (value: unknown): value is object =>
  typeof value === "function" || (typeof value === "object" && value !== null);

function mark(value: unknown, file: string): void {
  if (!isObject(value)) return;
  const files = store.marks.get(value);
  if (files) files.add(file);
  else store.marks.set(value, new Set([file]));
}

function note(element: ReactElement, fileName: string): void {
  // Some compilers leave the query of the module. Vite takes no path with a real "?".
  const file = fileName.split("?")[0].replaceAll("\\", "/");
  const { props } = element;
  const owner = element._owner ?? null;
  store.props.set(props, file);

  // A component that forwards something it received did not write it.
  const received = isObject(owner?.pendingProps) ? (owner.pendingProps as Record<string, unknown>) : {};
  if (props.children !== received.children) mark(props.children, file);
  if (owner) store.received.set(props, received);
  const forwarded = Object.values(received);
  for (const value of Object.values(props)) {
    if (isObject(value) && !store.values.has(value) && !forwarded.includes(value)) store.values.set(value, file);
  }

  // Kept by cloneElement: React 18 has the source, React 19 the stack.
  mark(element._source, file);
  const stack = element._debugStack;
  if (stack) {
    // After many elements at once React gives them all the same one, which then says nothing.
    store.marks.set(stack, store.marks.has(stack) ? (SHARED as Set<string>) : new Set([file]));
  }

  const kind = isObject(element.type) ? (element.type as { $$typeof?: symbol }).$$typeof : undefined;
  if (kind === MEMO || kind === LAZY) rememberMemo(store, props, file, owner);
}

export { Fragment };

export const jsxDEV: typeof createJsx = (type, props, key, isStatic, source, self) => {
  const element = createJsx(type, props, key, isStatic, source, self);
  store.count += 1;
  try {
    if (source?.fileName) {
      note(element, source.fileName);
      store.sites.set(element.props, siteOf(source.lineNumber, source.columnNumber));
    }
  } catch {
    // Losing an origin only costs a frame. It must never break the app.
  }
  return element;
};

/** Calls React's `createElement` on behalf of a file. */
export function createElementIn(
  file: string,
  createElement: (...args: unknown[]) => ReactElement,
  args: ArrayLike<unknown>,
  site?: string,
): ReactElement {
  const element = createElement(...Array.from(args));
  store.count += 1;
  try {
    note(element, file);
    store.created.add(element.props);
    if (site) store.sites.set(element.props, site);
  } catch {
    // Same as above.
  }
  return element;
}

/**
 * Called by every version of an app file with the fingerprints of its functions. Those of older
 * versions are kept: a component may still be on the page with them.
 */
export function defineFile(
  file: string,
  { functions, parts }: { functions: Record<string, string[]>; parts: Record<string, Part> },
  imports: Record<string, () => unknown>,
  hidden: boolean,
  query = "",
): void {
  const readImport = (name: string): unknown => {
    try {
      return imports[name]?.();
    } catch {
      return undefined; // Modules can import each other, and this one may not have run yet.
    }
  };
  for (const [print, uses] of Object.entries(functions)) {
    const definition = { uses, parts, readImport };
    const files = store.definitions.get(print);
    if (files) files.set(file, definition);
    else store.definitions.set(print, new Map([[file, definition]]));
  }
  if (hidden) store.hidden.add(file + query);
  else store.hidden.delete(file + query);
}
