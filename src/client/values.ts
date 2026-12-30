// Reads the data of the app without running its code. A proxy is the exception: nothing tells it
// apart from its target, so its traps for own properties and prototypes do run.
import type { Owner } from "../shared/origin";

/** Reads an own property, or gives undefined if only running a getter would tell. */
export function read(value: object, name: PropertyKey): unknown {
  try {
    return Object.getOwnPropertyDescriptor(value, name)?.value;
  } catch {
    return undefined; // A revoked proxy, or an import of a module that has not run yet.
  }
}

export interface GivenElement {
  type: unknown;
  props: object;
  _owner?: Owner | null;
}

export function asElement(value: object): GivenElement | undefined {
  const props = read(value, "props");
  if (typeof props !== "object" || props === null || typeof read(value, "$$typeof") !== "symbol") return undefined;
  return { type: read(value, "type"), props, _owner: read(value, "_owner") as Owner | null };
}

const mapValues = Map.prototype.values;
const setValues = Set.prototype.values;

/** What an object holds, one by one: the caller may stop long before the end. */
export function* valuesOf(value: object): Generator<unknown, void> {
  if (Array.isArray(value)) {
    const length = read(value, "length") as number;
    for (let index = 0; index < length; index += 1) yield read(value, index);
  } else if (value instanceof Map) {
    yield* mapValues.call(value);
  } else if (value instanceof Set) {
    yield* setValues.call(value);
  } else {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return;
    for (const name of Reflect.ownKeys(value)) yield read(value, name);
  }
}
