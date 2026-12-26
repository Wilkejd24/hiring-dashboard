// Dissolves the frame, or a whole page, from how it was into how it is (stories 19.12 and 19.14).

import { calm, colorsOf, copyOf, paint, pin } from "./motion-pictures";

/** The frame's parts on screen, as they look now. */
export function framesOf(root: ParentNode) {
  return [...root.querySelectorAll<HTMLElement>("[data-frame]")]
    .filter((el) => !el.closest("[data-leave]") && el.offsetWidth)
    .map((el) => {
      const copy = copyOf(el);
      paint(copy, colorsOf(el));
      // The little ring of a slow page (story 19.12) is done when the page is there.
      copy.querySelectorAll(".ui-working").forEach((ring) => ring.remove());
      return { of: el, copy, box: el.getBoundingClientRect(), scroll: el.querySelector(".overflow-y-auto")?.scrollTop ?? 0 };
    });
}

/**
 * The menu and the bars dissolve from how they were to how they are. `stays`: at the press the frame does not move, so
 * where it was measured before anything changed will do, and the page is not laid out once more.
 */
export function dissolveFrames(frames: ReturnType<typeof framesOf>, stays = false) {
  // Copies still going stay on top and finish; the new ones go under them, so no color jumps.
  const going = document.querySelector("[data-staff] > [data-leave][data-frame]");
  for (const { of, copy, box, scroll } of frames) {
    if (!stays && !of.offsetWidth) continue;
    copy.style.zIndex = copy.matches("aside") ? "15" : copy.matches("header") ? "20" : "30";
    // Where it is now: the page may start at another height, and going back scrolls just before the browser paints.
    pin(copy, stays ? box : of.getBoundingClientRect());
    going?.before(copy);
    if (!stays) requestAnimationFrame(() => (copy.style.top = `${of.getBoundingClientRect().top}px`));
    const list = copy.querySelector(".overflow-y-auto");
    if (list && scroll) list.scrollTop = scroll;
  }
}

/** Story 19.12: the frame alone dissolves. Measured and copied now; the function that comes back puts the copies there. */
export function frameDissolves() {
  if (calm()) return () => {};
  const frames = framesOf(document.querySelector("[data-staff]")!);
  return () => dissolveFrames(frames, true);
}

/** What lies below the window, a little further down so that no edge moves into sight. The rows of a table set its columns, so those stay. */
export function outOfSight(el: Element): Element[] {
  if (el.matches("table,svg")) return [];
  return [...el.children].flatMap((part) => {
    const { top, bottom } = part.getBoundingClientRect();
    return top > innerHeight + 80 ? [part] : bottom > innerHeight + 80 ? outOfSight(part) : [];
  });
}

/**
 * Story 19.12: what is on screen, a page or a held picture of one, and the frame dissolve into what comes under them. They
 * are measured and copied now; the function that comes back puts the copies there, once nothing more is measured.
 */
export function pageDissolves(seen: HTMLElement) {
  if (calm()) return () => {};
  const root = document.querySelector("[data-staff]")!;
  const frames = framesOf(root);
  const bar = Math.max(0, document.querySelector("header[data-frame]")?.getBoundingClientRect().bottom ?? 0);
  const { left, top, width } = seen.getBoundingClientRect();
  const held = document.createElement("div");
  held.className = "bg-bg";
  const colors = colorsOf(seen);
  // What lies below the window would be laid out only to go.
  const below = outOfSight(seen) as HTMLElement[];
  below.forEach((part) => (part.dataset.below = ""));
  const copy = copyOf(seen);
  below.forEach((part) => delete part.dataset.below);
  copy.querySelectorAll("[data-below]").forEach((part) => part.remove());
  const page = document.createElement("div");
  page.className = seen.className;
  page.append(...copy.childNodes);
  Object.assign(page.style, { position: "absolute", margin: 0, left: 0, top: `${top - bar}px`, width: `${width}px` });
  held.append(page);
  Object.assign(held.style, { zIndex: 11, overflow: "hidden" });
  return () => {
    dissolveFrames(frames, true);
    paint(held, colors);
    pin(held, { left, top: bar, width, height: innerHeight - bar });
  };
}
