// Still pictures of what is on screen, for motion (story 19.14): copied, painted and laid over the page until they go.

import { holdUntilDrawn, whenDrawn } from "./when-drawn";

/** A little over the longest time in `globals.css`: marks and copies are gone by then. */
export const OVER = 300;
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What asks the server for a file, and a canvas, whose copy is blank. A picture already on the screen is drawn instead. */
const FILES = "iframe,object,embed,video,audio,img,image,canvas";

/**
 * A copy never asks for a file again: opening a candidate's document or a receipt is logged as someone viewing it.
 * It is made in a document that loads nothing, and files are drawings or empty boxes of their size before it joins the page.
 */
export function copyOf(el: HTMLElement) {
  const copy = document.implementation.createHTMLDocument().importNode(el, true);
  const real = el.querySelectorAll(FILES);
  copy.querySelectorAll(FILES).forEach((file, i) => {
    const it = real[i]!;
    const { width, height } = it.getBoundingClientRect();
    const drawn = width > 0 && (it instanceof HTMLCanvasElement || (it instanceof HTMLImageElement && it.complete && it.naturalWidth > 0 && getComputedStyle(it).objectFit === "fill"));
    const box = document.createElement(drawn ? "canvas" : "span");
    if (drawn && box instanceof HTMLCanvasElement) {
      Object.assign(box, { width: width * devicePixelRatio, height: height * devicePixelRatio });
      box.getContext("2d")?.drawImage(it as HTMLImageElement | HTMLCanvasElement, 0, 0, box.width, box.height);
      box.className = file.getAttribute("class") ?? "";
    }
    Object.assign(box.style, { display: "inline-block", width: `${width}px`, height: `${height}px` });
    file.replaceWith(box);
  });
  return copy;
}

/** What a test, a screen reader, a script or the guide finds something by. */
const NAMES = ["id", "name", "data-testid", "data-guide", "role", "aria-live", "aria-label", "aria-busy"];

/** Not for people: a picture of what was there. No id, name or label of its own, so nothing finds it twice. */
export function still(copy: HTMLElement) {
  copy.inert = true;
  copy.ariaHidden = "true";
  copy.dataset.leave = "";
  for (const el of [copy, ...copy.querySelectorAll(NAMES.map((name) => `[${name}]`).join())]) for (const name of NAMES) el.removeAttribute(name);
  holdUntilDrawn(copy);
  whenDrawn(() => setTimeout(() => copy.remove(), OVER));
  // A window nobody looks at draws nothing.
  setTimeout(() => copy.remove(), OVER * 5);
  return copy;
}

/** Over the page, where the thing itself was. */
export function pin(copy: HTMLElement, { left, top, width, height }: { left: number; top: number; width: number; height?: number }) {
  Object.assign(copy.style, { position: "fixed", margin: 0, left: `${left}px`, top: `${top}px`, width: `${width}px`, height: height === undefined ? "" : `${height}px` });
  document.querySelector("[data-staff]")?.append(still(copy));
}

/** The colors in use where `el` is: they change with the module at once, and the picture keeps the old ones. */
export function colorsOf(el: Element) {
  const style = getComputedStyle(el);
  const names = document.querySelector('[data-testid="section-colors"]')?.textContent?.match(/--[\w-]+(?=:)/g) ?? [];
  return [...new Set(names)].map((name) => [name, style.getPropertyValue(name)] as const);
}
export const paint = (el: HTMLElement, colors: ReturnType<typeof colorsOf>) => colors.forEach(([name, value]) => el.style.setProperty(name, value));
