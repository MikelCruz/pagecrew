/** The few fields of React's internal tree this module relies on, same in React 18 and 19. */
export interface Fiber {
  tag: number;
  /** Type of the element that created it. A hot update only replaces `type`. */
  elementType: unknown;
  type: unknown;
  memoizedProps: unknown;
  memoizedState: unknown;
  stateNode: unknown;
  child: Fiber | null;
  sibling: Fiber | null;
  alternate: Fiber | null;
  pendingProps?: unknown;
  _debugOwner?: Fiber | null;
  _debugSource?: object | null; // React 18
  _debugStack?: object | null; // React 19
}

// React's work tags.
export const HOSTS = new Set([5, 26, 27]); // plain, hoistable and singleton DOM elements
export const PROVIDER = 10; // of a context
export const COMPONENTS = new Set([0, 1, 2, 11, 14, 15]); // functions, classes, forwardRef, memo
export const MEMO = 14; // its child fiber is the same element again, with props that may be older
export const SIMPLE_MEMO = 15; // one fiber, which keeps the old props when it skips a render
const OFFSCREEN = 22; // Suspense content; it has state while hidden
// Fibers made from an element and holding its props. The rest are fragments, text and internals.
export const ELEMENTS = new Set([...HOSTS, ...COMPONENTS, 8, 9, 10, 12, 13, 16]);

export function isHidden(fiber: Fiber): boolean {
  return fiber.tag === OFFSCREEN && fiber.memoizedState !== null;
}
