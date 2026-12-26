import { colorsOf, copyOf } from "@/components/motion/motion-pictures";
import type { Picture } from "./held-store";

/** Story 19.12: taking a picture of a page, and finding in the real page what was pressed in the picture. */

/** A page much longer than any list here is not kept: a phone has the memory to think of. */
const MOST_ELEMENTS = 4000;
/** What a page still on its way draws. `data-more` marks a part that is on its way and draws nothing. */
export const LOADING = '[aria-busy="true"], .animate-pulse, [data-more]';
/** Not part of the page: a dialog, an open menu, a message. */
const PASSING = 'dialog,.ui-menu,.ui-toast,[role="alert"],[role="status"],[role="dialog"]';
const TYPED = 'input:not([type="checkbox"],[type="radio"],[type="submit"],[type="button"],[type="hidden"]),textarea';

/** Whether the page is drawn dark now. Each module tints the ground a little, so only light against dark is told. */
export function isDark() {
  const [r = 255, g = 255, b = 255] = (getComputedStyle(document.querySelector("[data-staff]")!).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
  return r + g + b < 384;
}

/** The page as it looks: nothing finds it twice, no file in it is asked for again, and nothing typed is in it. */
export function pictureOf(main: HTMLElement): Picture | null {
  if (main.querySelector(LOADING) || main.getElementsByTagName("*").length > MOST_ELEMENTS) return null;
  // A plain block with the page's own classes and contents: there is only ever one `main`.
  const page = document.createElement("div");
  page.className = main.className;
  page.append(...copyOf(main).childNodes);
  page.querySelectorAll(PASSING).forEach((el) => el.remove());
  page.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TYPED).forEach((field) => {
    field.value = "";
    field.removeAttribute("value");
    if (field.tagName === "TEXTAREA") field.textContent = "";
  });
  page.querySelectorAll("[contenteditable]").forEach((el) => (el.textContent = ""));
  for (const el of page.querySelectorAll<HTMLElement>("*")) {
    for (const name of ["id", "name", "data-testid", "data-guide", "aria-live", "role"]) el.removeAttribute(name);
    if (el.matches("a,button,input,select,textarea,summary,[tabindex]")) el.tabIndex = -1;
  }
  return { page, colors: colorsOf(document.querySelector("[data-staff]")!), dark: isDark() };
}

/** What can be pressed again for the person: a press that opens or does something, not a place to type or choose. */
export const PRESSABLE = "button,summary,a";

/** A pressed thing as the person saw it: itself, and the row or block around it. */
function seen(el: Element) {
  const around = el.closest("li,tr,article,section,form,fieldset,details") ?? el.parentElement;
  return JSON.stringify([el.tagName, el.textContent, el.getAttribute("aria-label"), el.getAttribute("href"), around?.textContent]);
}

/**
 * What may be pressed for the person: only what opens something. Much else here changes what is stored at one press
 * (Confirm, Mark done, Remove, Retry), so a button says it only opens with `data-opens`; one not marked just waits.
 */
const OPENS = "summary,[data-opens]";

/** The same opener in the real page, when it is there unchanged and is the only one like it; otherwise nothing. */
export function sameIn(main: HTMLElement, pressed: Element): HTMLElement | null {
  if (!pressed.matches(OPENS)) return null;
  const want = seen(pressed);
  const found = [...main.querySelectorAll<HTMLElement>(OPENS)].filter((el) => seen(el) === want);
  return found.length === 1 && !found[0]!.matches(":disabled") ? found[0]! : null;
}
