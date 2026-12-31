// Which files make a good demo tour: those where a frame can be seen, and shows something.
import { DEMO_FILES_LIMIT } from "../shared/demo";
import { isCovered } from "./cover";
import { boxOf, intersect, isInView } from "./geometry";
import { listRenderedFiles, resolveFile } from "./resolve";
import { isInside, isSeen, MODALS, openModals } from "./seen";

/** Above this share of the screen, a frame goes around nearly everything and shows nothing. */
const NEARLY_ALL = 0.7;

/** The lower, the better: on screen, filling it, out of view, hidden or covered. */
function rank(file: string, modals: Element[]): number {
  let best = 3;
  for (const group of resolveFile(file)) {
    const seenBy = (away: boolean) =>
      group.filter((one) => isSeen(one, away) && (modals.length === 0 || isInside(one, modals)));
    const seen = seenBy(false);
    const box = boxOf(seen);
    if (box && isInView(box, innerWidth, innerHeight)) {
      const part = intersect(box, { x: 0, y: 0, w: innerWidth, h: innerHeight })!;
      if (isCovered(seen, part)) continue;
      best = Math.min(best, part.w * part.h > NEARLY_ALL * innerWidth * innerHeight ? 1 : 0);
    } else {
      const away = boxOf(seenBy(true));
      if (away && !isInView(away, innerWidth, innerHeight)) best = Math.min(best, 2);
    }
  }
  return best;
}

/** So many on screen are enough for three agents to be on a different one each. */
const ENOUGH = 3;

/**
 * The files to tour, best first: those on screen, adding the ones that fill it only if they are
 * too few, and those that cannot be seen only if nothing is on screen. Empty if it cannot be
 * told: the app is left alone.
 */
export function tourFiles(): string[] {
  try {
    const modals = openModals(document.querySelectorAll(MODALS));
    const ranked = listRenderedFiles().map((file) => ({ file, rank: rank(file, modals) }));
    const at = (...ranks: number[]) => ranks.flatMap((wanted) => ranked.filter((one) => one.rank === wanted));
    let chosen = at(0);
    if (chosen.length < ENOUGH) chosen = at(0, 1);
    if (chosen.length === 0) chosen = at(2, 3);
    return chosen.slice(0, DEMO_FILES_LIMIT).map(({ file }) => file);
  } catch {
    return [];
  }
}
