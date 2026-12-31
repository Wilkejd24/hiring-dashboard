/**
 * Fits the drawn pages to the frame's width, so there is no sideways scrolling. Where a whole page would be too small
 * to read (a phone), its lines wrap at a narrower width instead.
 */

/** Below this the page is laid out again, not only shrunk. */
const NARROW_BELOW = 600;
/** The width a narrow page is laid out at before it is scaled to the screen: text stays readable. */
const NARROW_LAYOUT = 500;
const GUTTER = 24;

export function fitPage(frame: HTMLIFrameElement): void {
  const body = frame.contentDocument?.body;
  const width = frame.clientWidth;
  if (!body || !width) return;
  body.style.zoom = "1";
  const narrow = width < NARROW_BELOW;
  body.classList.toggle("narrow", narrow);
  body.style.width = narrow ? `${NARROW_LAYOUT}px` : "";
  if (narrow) {
    body.style.zoom = String(width / NARROW_LAYOUT);
    return;
  }
  const widest = Math.max(0, ...Array.from(body.querySelectorAll<HTMLElement>("section.docx"), (page) => page.offsetWidth));
  if (widest) body.style.zoom = String(Math.min(1, (width - GUTTER) / widest));
}
