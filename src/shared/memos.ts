// A `memo` that skips a render keeps the props of the element it had before, even when the
// new one was written in another file. Nothing in React tells them apart afterwards, so this
// remembers which files could have written an element with the same props.
import { type OriginStore, type Owner, sameOwner } from "./origin";

/** Past this many different props per file and component, any of them could match. */
const LIMIT = 50;

type Props = Record<string, unknown>;

/** The comparison `memo` does by default. */
export function sameProps(a: object, b: object): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is((a as Props)[key], (b as Props)[key]))
  );
}

function usesOf(store: OriginStore, owner: Owner | null): Map<string, object[] | "many"> | undefined {
  if (!owner) return store.memos.get(store);
  return store.memos.get(owner) ?? (owner.alternate ? store.memos.get(owner.alternate) : undefined);
}

export function rememberMemo(store: OriginStore, props: object, file: string, owner: Owner | null): void {
  store.owners.set(props, owner);
  let uses = usesOf(store, owner);
  if (!uses) {
    uses = new Map();
    store.memos.set(owner ?? store, uses);
  }
  const known = uses.get(file);
  if (!known) uses.set(file, [props]);
  else if (known === "many" || known.some((other) => sameProps(other, props))) return;
  else if (known.length < LIMIT) known.push(props);
  else uses.set(file, "many");
}

/**
 * Files that may have written the `memo` element now on the page, given the props it keeps.
 * Undefined when only `origin` could.
 */
export function memoSuspects(
  store: OriginStore,
  props: object,
  origin: string,
  owner: Owner | null | undefined,
): Set<string> | undefined {
  // Another component creates it now, so these props are from an element already gone.
  if (!sameOwner(store.owners.get(props), owner)) return new Set([origin]);
  const suspects = new Set([origin]);
  for (const [file, known] of usesOf(store, owner ?? null) ?? []) {
    if (known === "many" || known.some((other) => sameProps(other, props))) suspects.add(file);
  }
  return suspects.size > 1 ? suspects : undefined;
}
