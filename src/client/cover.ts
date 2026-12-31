// Whether something of the app is painted over what an element shows: a drawer, a dialog or a
// menu that does not say what it is.
import type { Box } from "./geometry";
import { styleOf } from "./seen";

/** Where to try, as fractions of the box: the middle and near each corner. */
const POINTS = [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]];

/** What a click at a point would reach, also inside open shadow roots. */
function hitAt(x: number, y: number): Element | null {
  let hit = document.elementFromPoint(x, y);
  while (hit?.shadowRoot) {
    const inner = hit.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === hit) break;
    hit = inner;
  }
  return hit;
}

const parentOf = (node: Node): Node | null => node.parentNode ?? (node as ShadowRoot).host ?? null;

function holds(container: Node, node: Node): boolean {
  for (let one: Node | null = node; one; one = parentOf(one)) if (one === container) return true;
  return false;
}

/**
 * True if no point of the part that shows reaches the group, something inside it or something
 * around it, which is what a gap in a wrapper gives. Content that cannot be hit says nothing.
 */
export function isCovered(group: Element[], part: Box): boolean {
  // Unless the whole app inherits it from the body, as under the modal of a library.
  const inert = group.every((element) => styleOf(element).pointerEvents === "none");
  if (inert && styleOf(document.body).pointerEvents !== "none") return false;
  let hits = 0;
  for (const [fx, fy] of POINTS) {
    const hit = hitAt(part.x + part.w * fx, part.y + part.h * fy);
    if (!hit) continue;
    if (group.some((element) => holds(element, hit) || holds(hit, element))) return false;
    hits++;
  }
  return hits > 0;
}
