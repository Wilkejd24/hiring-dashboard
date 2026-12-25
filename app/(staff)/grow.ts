/**
 * Story 19.27: a sheet or menu grows out of the button that opened it and goes back into it (DESIGN.md "Motion").
 * Only what is behind the words changes shape: the sheet itself is there, whole, from the first moment, so it can be
 * pressed and typed in. With reduced motion, or a browser that can't, this does nothing and it opens as before.
 */

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** In ms. The built CSS says ".26s" where `globals.css` says "260ms". */
const time = (name: string) => {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return (parseFloat(value) || 0) * (value.endsWith("ms") ? 1 : 1000);
};
const running = new WeakMap<HTMLElement, () => void>();

/** The part of the window a box takes, as a clip of the whole window. */
const clip = ({ left, top, right, bottom }: DOMRect, corners: string) =>
  `inset(${top}px ${document.documentElement.clientWidth - right}px ${innerHeight - bottom}px ${left}px round ${corners})`;

/** The words wait until the ground is under them, then land this long after each other, at most so many times. */
const WORDS = 100;
const STEP = 8;
const STEPS = 7;

/** One of the rows that come after each other; the last of them is there at `end`. */
const landing = (row: Element, i: number, start: number, end: number) =>
  row.animate([{ opacity: 0, translate: "0 4px" }, { opacity: 1, translate: "0 0" }], { duration: end - start - STEPS * STEP, delay: start + Math.min(i, STEPS) * STEP, easing: "ease-out", fill: "backwards" });

/** Search results come in under the bar, all of them within the time a page takes. */
export function land(rows: Iterable<Element>) {
  const end = time("--motion-page");
  if (calm() || end <= STEPS * STEP) return;
  [...rows].forEach((row, i) => typeof row.animate === "function" && landing(row, i, 0, end));
}

/**
 * Grows `panel` from `button`, or back into it. `rows` land after each other on the way in. Returns whether it did.
 * `panel` draws its own ground, edge and shadow again when this is over.
 */
export function grow(panel: HTMLElement, button: HTMLElement | null, way: "open" | "close", rows: Iterable<Element>, over?: DOMRect) {
  running.get(panel)?.();
  if (!button?.isConnected || !button.offsetWidth || calm() || typeof panel.animate !== "function") return false;
  const lines = [...rows];
  // Its usual way in would move it while it is measured.
  panel.dataset.grown = "";
  const from = button.getBoundingClientRect();
  const to = over ?? panel.getBoundingClientRect();
  // Scrolled away behind it: nothing to come from.
  if (from.bottom < 0 || from.top > innerHeight || !to.width) {
    delete panel.dataset.grown;
    return false;
  }

  const look = getComputedStyle(panel);
  const pressed = getComputedStyle(button);
  const duration = time(way === "open" ? "--motion-page" : "--motion-move");
  if (duration <= WORDS + STEPS * STEP) return false;
  const easing = getComputedStyle(document.documentElement).getPropertyValue("--motion-ease").trim() || "ease";
  const direction = way === "open" ? "normal" : "reverse";
  const ground = document.createElement("span");
  ground.ariaHidden = "true";
  ground.dataset.ground = "";
  const icon = button.querySelector("svg")?.cloneNode(true) as SVGElement | undefined;
  // In px, so it goes evenly to the sheet's own corners.
  const small = clip(from, `${Math.min(parseFloat(pressed.borderRadius) || 0, from.width / 2, from.height / 2)}px`);
  const bare = /^(transparent|rgba\(.*, 0\))$/.test(pressed.backgroundColor);
  const whole = clip(to, look.borderRadius);
  const plain = look.backgroundColor;
  panel.append(ground);
  panel.dataset.growing = way;
  const all = [
    ground.animate([{ clipPath: small }, { clipPath: whole, offset: 0.8 }, { clipPath: whole }], { duration, easing, direction, fill: "both" }),
    // A button with no color of its own (the name) lends none: the ground comes up out of it.
    ground.animate(bare ? [{ backgroundColor: plain, opacity: 0 }, { backgroundColor: plain, opacity: 1, offset: 0.3 }, { backgroundColor: plain, opacity: 1 }] : [{ backgroundColor: pressed.backgroundColor }, { backgroundColor: plain, offset: 0.5 }, { backgroundColor: plain }], { duration, direction, fill: "both" }),
  ];
  // The button's own sign goes out as the sheet leaves it, and comes back as it returns.
  if (icon && from.width === from.height) {
    const at = button.querySelector("svg")!.getBoundingClientRect();
    Object.assign(icon.style, { position: "fixed", left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px`, color: pressed.color });
    ground.append(icon);
    all.push(icon.animate([{ opacity: 1 }, { opacity: 0, offset: 0.45 }, { opacity: 0 }], { duration, direction, fill: "both" }));
  }
  lines.forEach((row, i) => {
    all.push(
      way === "open"
        ? landing(row, i, WORDS, duration)
        : row.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration / 2, easing, fill: "forwards" }),
    );
  });
  const end = () => {
    running.delete(panel);
    // A picture of a sheet is done with. A menu that stays on the page is gone at once, not faded a second time.
    if (way === "close" && panel.dataset.leave !== undefined) return panel.remove();
    if (way === "close") panel.style.transition = "none";
    all.forEach((a) => a.cancel());
    ground.remove();
    delete panel.dataset.growing;
    if (way === "close") {
      void panel.offsetWidth;
      panel.style.transition = "";
    }
  };
  running.set(panel, end);
  all[0]!.onfinish = end;
  return true;
}
