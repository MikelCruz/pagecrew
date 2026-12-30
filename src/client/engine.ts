// Flight of a cursor: one curve that leaves fast and settles without overshoot.
export interface Point {
  x: number;
  y: number;
}

export interface Flight {
  from: Point;
  /** Which way it leaves: relative to `from`, or fixed by the speed it had. */
  lead: (to: Point) => Point;
  start: number;
  ms: number;
}

export const MIN_MS = 150;
export const MAX_MS = 600;

/** Only a trip across the whole screen takes the maximum. */
export function duration(distance: number, diagonal: number, max = MAX_MS): number {
  return MIN_MS + (max - MIN_MS) * Math.min(1, distance / diagonal) ** 0.7;
}

/**
 * A new flight. With a `velocity` in px/ms it goes on from there, so changing target never stops
 * the cursor. From rest it leaves at an angle of `bend` radians, which makes the curve.
 */
export function takeOff(from: Point, velocity: Point | null, bend: number, start: number, ms: number): Flight {
  const lead = velocity
    ? () => ({ x: from.x + (velocity.x * ms) / 3, y: from.y + (velocity.y * ms) / 3 })
    : (to: Point) => {
        const dx = (to.x - from.x) * 0.55;
        const dy = (to.y - from.y) * 0.55;
        const cos = Math.cos(bend);
        const sin = Math.sin(bend);
        return { x: from.x + dx * cos - dy * sin, y: from.y + dx * sin + dy * cos };
      };
  return { from, lead, start, ms };
}

/** Where a flight to `to`, which may move, is at `now`. */
export function sample(flight: Flight, to: Point, now: number) {
  const t = Math.min(1, Math.max(0, (now - flight.start) / flight.ms));
  const u = 1 - t;
  const { from } = flight;
  let c = flight.lead(to);
  // A speed that would carry it past the target is turned down.
  const reach = Math.hypot(to.x - from.x, to.y - from.y) * 0.7 + 1;
  const length = Math.hypot(c.x - from.x, c.y - from.y);
  if (length > reach) c = { x: from.x + ((c.x - from.x) * reach) / length, y: from.y + ((c.y - from.y) * reach) / length };
  // A cubic whose second control point is the target, where it arrives with no speed.
  const at = (a: number, b: number, d: number) => u * u * u * a + 3 * u * u * t * b + (3 * u * t * t + t * t * t) * d;
  const speed = (a: number, b: number, d: number) => (3 * u * u * (b - a) + 6 * u * t * (d - b)) / flight.ms;
  return {
    x: at(from.x, c.x, to.x),
    y: at(from.y, c.y, to.y),
    velocity: { x: speed(from.x, c.x, to.x), y: speed(from.y, c.y, to.y) },
    /** From 0 to 1 over the last 150 ms. */
    landing: Math.min(1, Math.max(0, 1 - (flight.ms - (now - flight.start)) / MIN_MS)),
    done: t === 1,
  };
}
