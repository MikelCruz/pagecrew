export const ORIGIN_ID = "\0pagecrew:origin";
export const CLIENT_ID = "\0pagecrew:client";

/** Lives in the browser at `globalThis[Symbol.for("pagecrew.origin")]`. */
export interface OriginStore {
  /** Vite root, with "/". */
  root: string;
  /** Props object of each element, to the absolute path of the file that wrote it. */
  props: WeakMap<object, string>;
  /**
   * Objects that stay with an element when it is cloned or built again, to the files that
   * wrote them. They can only cast doubt: they are not exclusive enough to prove an origin.
   */
  marks: WeakMap<object, Set<string>>;
  /** Grows with every element created, so the client knows when to look for new roots. */
  created: number;
}

/**
 * Stands in for `react/jsx-dev-runtime`: creates the same elements and notes, outside of
 * them, which file each one comes from.
 */
export function originModule(root: string): string {
  return `import { Fragment, jsxDEV as createElement } from "react/jsx-dev-runtime";

const store = (globalThis[Symbol.for("pagecrew.origin")] ??= {
  root: ${JSON.stringify(root)},
  props: new WeakMap(),
  marks: new WeakMap(),
  created: 0,
});

function mark(object, file) {
  if (typeof object !== "object" || object === null) return;
  const files = store.marks.get(object);
  if (files) files.add(file);
  else store.marks.set(object, new Set([file]));
}

function note(element, fileName) {
  const file = fileName.replaceAll("\\\\", "/");
  store.props.set(element.props, file);
  // A component that forwards its children did not write them.
  const { children } = element.props;
  if (children !== element._owner?.pendingProps?.children) mark(children, file);
  // Kept by cloneElement: React 18 has the first one, React 19 the second.
  mark(element._source, file);
  mark(element._debugStack, file);
}

export { Fragment };
export function jsxDEV(type, props, key, isStatic, source, self) {
  const element = createElement(type, props, key, isStatic, source, self);
  store.created += 1;
  try {
    if (source?.fileName) note(element, source.fileName);
  } catch {
    // Losing an origin only costs a frame. It must never break the app.
  }
  return element;
}
`;
}
