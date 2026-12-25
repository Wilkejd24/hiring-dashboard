/**
 * Story 19.29: motion starts once the screen has what it needs. The frame in which a page, a dialog or a picture joins
 * the document is the slow one; motion that has already begun by then skips the time it took, which is seen as a jerk.
 * `then` runs after that frame has been drawn.
 */
export function whenDrawn(then: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(then));
}

/** Motion of `el` waits at its first moment (`data-hold` in `globals.css`) until it is drawn. It can be pressed meanwhile. */
export function holdUntilDrawn(el: HTMLElement) {
  el.dataset.hold = "";
  whenDrawn(() => delete el.dataset.hold);
}
