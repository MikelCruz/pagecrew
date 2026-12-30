export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Distance of the edge arrow from the border. */
const EDGE = 16;

export function union(boxes: Box[]): Box | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const { x, y, w, h } of boxes) {
    if (w <= 0 || h <= 0) continue;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + w);
    bottom = Math.max(bottom, y + h);
  }
  return left === Infinity ? null : { x: left, y: top, w: right - left, h: bottom - top };
}

export function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

export function overlaps(a: Box, b: Box): boolean {
  return intersect(a, b) !== null;
}

export function isInView(b: Box, vw: number, vh: number): boolean {
  return b.x < vw && b.x + b.w > 0 && b.y < vh && b.y + b.h > 0;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Where the arrow to a box out of view goes, and which way it points, in radians. */
export function edgePoint(b: Box, vw: number, vh: number): { x: number; y: number; angle: number } {
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const x = clamp(cx, EDGE, vw - EDGE);
  const y = clamp(cy, EDGE, vh - EDGE);
  return { x, y, angle: Math.atan2(cy - y, cx - x) };
}

/** Index of the first candidate inside `view` that covers nothing taken, or -1. */
export function firstFree(candidates: Box[], taken: Box[], view: Box): number {
  return candidates.findIndex(
    (box) =>
      box.x >= view.x &&
      box.y >= view.y &&
      box.x + box.w <= view.x + view.w &&
      box.y + box.h <= view.y + view.h &&
      !taken.some((other) => overlaps(box, other)),
  );
}

function rectOf(element: Element): Box {
  let rect = element.getBoundingClientRect();
  // `display: contents` has no box of its own, but what is inside has.
  if (rect.width === 0 && rect.height === 0) {
    const range = element.ownerDocument.createRange();
    range.selectNodeContents(element);
    rect = range.getBoundingClientRect();
  }
  return { x: rect.x, y: rect.y, w: rect.width, h: rect.height };
}

/** The union of a group in viewport coordinates. */
export function boxOf(group: Element[]): Box | null {
  return union(group.map(rectOf));
}
