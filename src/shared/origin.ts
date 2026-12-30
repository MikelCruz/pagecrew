/** The part of a React fiber that identifies the component creating an element. */
export interface Owner {
  alternate: Owner | null;
  pendingProps?: unknown;
}

/** Lives in the browser at `globalThis[Symbol.for("pagecrew.origin")]`. */
export interface OriginStore {
  /** Vite root, with "/". */
  root: string;
  /** Props object of each element, to the absolute path of the file that wrote it. */
  props: WeakMap<object, string>;
  /**
   * Props of the elements made with createElement. Only the file that wrote the call may use
   * their origin: it could be building again an element of another file.
   */
  created: WeakSet<object>;
  /**
   * Objects that stay with an element when it is cloned or built again, to the files that
   * wrote them. They can only cast doubt: they are not exclusive enough to prove an origin.
   */
  marks: WeakMap<object, Set<string>>;
  /** Functions and objects passed as props, to the first file that passed them. Also only doubt. */
  values: WeakMap<object, string>;
  /** Props of `memo` elements, to the component that created them. */
  owners: WeakMap<object, Owner | null>;
  /** Props each file gave to `memo` elements, by the component that created them. */
  memos: WeakMap<object, Map<string, object[] | "many">>;
  /** Props of each element, to the props of the component that created it. */
  received: WeakMap<object, object>;
  /** Props of each element, to where it is in its file. Those made with createElement have none. */
  sites: WeakMap<object, string>;
  /**
   * Fingerprint of each function, to the files that define it. The value says whether it holds
   * every createElement call of the file.
   */
  definitions: Map<string, Map<string, boolean>>;
  /** Files whose current version may create elements this cannot see. */
  hidden: Set<string>;
  /** Grows with every element, so the client knows when to look for new roots. */
  count: number;
}

export const STORE_KEY = Symbol.for("pagecrew.origin");

/** React keeps two fibers per component and alternates between them. */
export function sameOwner(a: Owner | null | undefined, b: Owner | null | undefined): boolean {
  return (a ?? null) === (b ?? null) || (a != null && b != null && a.alternate === b);
}
