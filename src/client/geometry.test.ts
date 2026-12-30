import { describe, expect, it } from "vitest";
import { edgePoint, firstFree, intersect, isInView, overlaps, union } from "./geometry";

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });

describe("union", () => {
  it("covers every box", () => {
    expect(union([box(10, 10, 10, 10), box(30, 5, 10, 40)])).toEqual(box(10, 5, 30, 40));
  });
  it("leaves out empty boxes", () => {
    expect(union([box(0, 0, 0, 0), box(30, 5, 10, 40), box(500, 500, 10, 0)])).toEqual(box(30, 5, 10, 40));
  });
  it("is null with nothing to cover", () => {
    expect(union([])).toBeNull();
    expect(union([box(5, 5, 0, 10)])).toBeNull();
  });
});

describe("isInView", () => {
  it.each([box(-49, 0, 50, 10), box(799, 0, 50, 10), box(0, -9, 50, 10), box(0, 599, 50, 10)])("sees 1 px of %o", (b) => {
    expect(isInView(b, 800, 600)).toBe(true);
  });
  it.each([box(-50, 0, 50, 10), box(800, 0, 50, 10), box(0, -10, 50, 10), box(0, 600, 50, 10)])("does not see %o", (b) => {
    expect(isInView(b, 800, 600)).toBe(false);
  });
});

describe("edgePoint", () => {
  const angle = (dx: number, dy: number) => Math.atan2(dy, dx);
  it.each([
    ["above", box(390, -200, 20, 20), { x: 400, y: 16, angle: angle(0, -1) }],
    ["below", box(390, 900, 20, 20), { x: 400, y: 584, angle: angle(0, 1) }],
    ["left", box(-300, 290, 20, 20), { x: 16, y: 300, angle: angle(-1, 0) }],
    ["right", box(1000, 290, 20, 20), { x: 784, y: 300, angle: angle(1, 0) }],
  ])("is on the %s border", (_side, b, expected) => {
    expect(edgePoint(b, 800, 600)).toEqual(expected);
  });
  it("points diagonally from a corner", () => {
    const point = edgePoint(box(890, 690, 20, 20), 800, 600);
    expect(point).toMatchObject({ x: 784, y: 584 });
    expect(point.angle).toBeCloseTo(angle(116, 116));
  });
});

describe("intersect and overlaps", () => {
  it("keeps the common part, or null", () => {
    expect(intersect(box(0, 0, 10, 10), box(5, 5, 10, 10))).toEqual(box(5, 5, 5, 5));
    expect(intersect(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBeNull();
    expect(overlaps(box(0, 0, 10, 10), box(9, 9, 10, 10))).toBe(true);
    expect(overlaps(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBe(false);
  });
});

describe("firstFree", () => {
  const view = box(0, 0, 100, 100);
  it("takes the first candidate that is inside and clear", () => {
    const candidates = [box(95, 0, 20, 10), box(0, 0, 20, 10), box(30, 0, 20, 10)];
    expect(firstFree(candidates, [box(0, 0, 25, 10)], view)).toBe(2);
  });
  it("is -1 when none fits", () => {
    expect(firstFree([box(95, 0, 20, 10)], [], view)).toBe(-1);
  });
});
