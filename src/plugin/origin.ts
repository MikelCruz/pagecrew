export const ORIGIN_ID = "\0pagecrew:origin";
export const CLIENT_ID = "\0pagecrew:client";

/** Lives in the browser at `globalThis[Symbol.for("pagecrew.origin")]`. */
export interface OriginStore {
  /** Vite root, with "/". */
  root: string;
  /** Props object of each element, to the absolute path of the file that wrote it. */
  props: WeakMap<object, string>;
  /** Absolute path of a file, to the components that create its elements when they render. */
  defs: Map<string, Set<unknown>>;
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
  defs: new Map(),
});

function note(element, fileName) {
  const file = fileName.replaceAll("\\\\", "/");
  store.props.set(element.props, file);
  const component = element._owner?.type;
  if (!component) return;
  const components = store.defs.get(file);
  if (components) components.add(component);
  else store.defs.set(file, new Set([component]));
}

export { Fragment };
export function jsxDEV(type, props, key, isStatic, source, self) {
  const element = createElement(type, props, key, isStatic, source, self);
  try {
    if (source?.fileName) note(element, source.fileName);
  } catch {
    // Losing an origin only costs a frame. It must never break the app.
  }
  return element;
}
`;
}
