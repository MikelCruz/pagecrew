// Whether what an element paints can be seen. A frame on what cannot would point at something else.
const CHECK = {
  visibilityProperty: true,
  opacityProperty: true,
  contentVisibilityAuto: true,
  // Their names before the current ones.
  checkVisibilityCSS: true,
  checkOpacity: true,
};
/** For what is out of view, where a scroll may reveal it: only what was hidden on purpose counts. */
const CHECK_AWAY = { visibilityProperty: true, checkVisibilityCSS: true };

/** Live declarations, so each element is asked for its own only once. */
const styles = new WeakMap<Element, CSSStyleDeclaration>();

export function styleOf(element: Element): CSSStyleDeclaration {
  let style = styles.get(element);
  if (!style) styles.set(element, (style = getComputedStyle(element)));
  return style;
}

export function isSeen(element: Element, away = false): boolean {
  const style = styleOf(element);
  if (style.display === "contents") {
    // It has no box, so what is inside answers, or else what is around.
    if (style.visibility !== "visible") return false;
    if (element.children.length > 0) return Array.from(element.children).some((child) => isSeen(child, away));
    let around = element.parentElement;
    while (around && styleOf(around).display === "contents") around = around.parentElement;
    return around !== null && isSeen(around, away);
  }
  // Its own box is painted, but nothing in it.
  if (style.contentVisibility === "hidden") return false;
  return element.checkVisibility?.(away ? CHECK_AWAY : CHECK) ?? style.visibility === "visible";
}

export const MODALS = 'dialog[open], [aria-modal="true"]';

/** What covers the rest of the page, among the elements that match `MODALS`. */
export function openModals(candidates: Iterable<Element>): Element[] {
  const open: Element[] = [];
  for (const candidate of candidates) {
    if (!candidate.isConnected) continue;
    if (candidate instanceof HTMLDialogElement) {
      try {
        if (candidate.matches(":modal")) open.push(candidate);
      } catch {
        // A browser without the selector.
      }
      continue;
    }
    const { width, height, right, bottom, left, top } = candidate.getBoundingClientRect();
    const shown = width > 0 && height > 0 && right > 0 && bottom > 0 && left < innerWidth && top < innerHeight;
    if (!shown || !isSeen(candidate)) continue;
    // Its backdrop, if it has one, is part of it.
    let outermost = candidate;
    for (let node = candidate.parentElement; node && node !== document.body; node = node.parentElement) {
      if (styleOf(node).position === "fixed") outermost = node;
    }
    open.push(outermost);
  }
  return open;
}

/** Whether an element is inside one of these, also through shadow roots. */
export function isInside(element: Element, containers: Element[]): boolean {
  for (let node: Node | null = element; node; node = node.parentNode ?? (node as ShadowRoot).host ?? null) {
    if (containers.includes(node as Element)) return true;
  }
  return false;
}
