"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * Story 19.14: motion between staff pages (DESIGN.md "Motion"). The times and easings are in `globals.css`; this only
 * marks what has just come or gone, after React has put it on the page. The page is there and can be pressed from the
 * first moment, and nothing waits for an animation. With reduced motion it does nothing at all.
 */

/** A little over the longest time in `globals.css`: marks and copies are gone by then. */
const OVER = 260;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What asks the server for a file, and a canvas, whose copy is blank. */
const FILES = "iframe,object,embed,video,audio,img,image,canvas";

/**
 * A copy never asks for a file again: opening a candidate's document or a receipt is logged as someone viewing it.
 * It is made in a document that loads nothing, and files are empty boxes of their size before it joins the page.
 */
function copyOf(el: HTMLElement) {
  const copy = document.implementation.createHTMLDocument().importNode(el, true);
  const real = el.querySelectorAll(FILES);
  copy.querySelectorAll(FILES).forEach((file, i) => {
    const { width, height } = real[i]!.getBoundingClientRect();
    const box = document.createElement("span");
    Object.assign(box.style, { display: "inline-block", width: `${width}px`, height: `${height}px` });
    file.replaceWith(box);
  });
  return copy;
}

/** Not for people: a picture of what was there. No id, name or label of its own, so nothing finds it twice. */
function still(copy: HTMLElement) {
  copy.inert = true;
  copy.ariaHidden = "true";
  copy.dataset.leave = "";
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) for (const name of ["id", "name", "data-testid", "role", "aria-live", "aria-label", "aria-busy"]) el.removeAttribute(name);
  setTimeout(() => copy.remove(), OVER);
  return copy;
}

/** Over the page, where the thing itself was. */
function pin(copy: HTMLElement, { left, top, width, height }: { left: number; top: number; width: number; height?: number }) {
  Object.assign(copy.style, { position: "fixed", margin: 0, left: `${left}px`, top: `${top}px`, width: `${width}px`, height: height === undefined ? "" : `${height}px` });
  document.querySelector("[data-staff]")?.append(still(copy));
}

/** Something fixed to the window, or that measures itself, would be off while its parent moves: those only fade. */
const HELD = '.fixed,[class*=":fixed"],[data-practice]';

function enter(page: HTMLElement) {
  const blocks = page.ariaBusy === "true" || page.childElementCount === 0 ? [page] : [...page.children];
  blocks.forEach((block, at) => {
    if (!(block instanceof HTMLElement)) return;
    block.dataset.enter = page.ariaBusy === "true" || block.closest(HELD) || block.querySelector(HELD) ? "fade" : String(Math.min(at, 2));
    setTimeout(() => delete block.dataset.enter, OVER);
  });
}

/**
 * Watches the staff pages for a new page, and for menus and saved messages that go. A page comes in once: when the
 * address has changed, and when it takes over from its loading screen. Parts that stream in later just appear.
 */
export function PageMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-staff]")!;
    let path = location.pathname;
    let loading: Element | undefined;
    const watch = new MutationObserver((records) => {
      const moved = path !== location.pathname;
      path = location.pathname;
      if (calm()) return;
      const elements = (nodes: NodeList) => [...nodes].filter((n): n is HTMLElement => n instanceof HTMLElement && !("leave" in n.dataset));
      const added = records.flatMap((r) => elements(r.addedNodes)).filter((n) => n.isConnected);
      const gone = records.flatMap((r) => elements(r.removedNodes).map((n) => ({ n, r })));
      const was = loading && gone.some(({ n }) => n.contains(loading!)) ? loading : undefined;
      if (moved || was) {
        const pages = added.filter((n) => n.closest("main") && !added.some((a) => a !== n && a.contains(n)));
        // The loading screen fades away over the page that takes its place.
        if (was && !moved && pages[0]) {
          const { left, top, width } = pages[0].getBoundingClientRect();
          pin(copyOf(was as HTMLElement), { left, top, width });
        }
        loading = pages.flatMap((p) => [p, ...p.querySelectorAll('[aria-busy="true"]')]).find((n) => n.ariaBusy === "true" && n.parentElement?.matches("main,[data-pages]"));
        pages.forEach(enter);
      }
      if (moved) return;
      for (const { n, r } of gone) {
        const kind = [".ui-menu", ".ui-toast"].find((k) => n.matches(k));
        // Another one in its place shows itself.
        if (!kind || !r.target.isConnected || (r.target as Element).querySelector(kind)) continue;
        r.target.insertBefore(still(copyOf(n)), r.nextSibling?.parentNode === r.target ? r.nextSibling : null);
      }
    });
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);
  return null;
}

/** Inside a dialog's content: when that goes, a copy of the dialog fades out. React runs this before it takes it away. */
export function DialogLeaves() {
  const mark = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const dialog = mark.current!.closest("dialog")!;
    // Opened again before the last one was gone: that one stops here.
    document.querySelectorAll("[data-staff] > [data-leave]").forEach((copy) => copy.remove());
    return () => {
      if (!dialog.open || calm()) return;
      const box = dialog.getBoundingClientRect();
      const copy = document.createElement("div");
      copy.className = `${dialog.className} overflow-hidden`;
      copy.append(...copyOf(dialog).childNodes);
      const typed = dialog.querySelectorAll<HTMLTextAreaElement | HTMLSelectElement>("textarea,select");
      copy.querySelectorAll<HTMLTextAreaElement | HTMLSelectElement>("textarea,select").forEach((el, i) => (el.value = typed[i]!.value));
      const behind = document.createElement("div");
      behind.className = "bg-backdrop";
      // Over the top bar and the tab bar too, as the dialog was.
      behind.style.zIndex = copy.style.zIndex = "60";
      pin(behind, { left: 0, top: 0, width: innerWidth, height: innerHeight });
      pin(copy, box);
      copy.scrollTop = dialog.scrollTop;
    };
  }, []);
  return <span ref={mark} hidden />;
}

/** For a menu's list: the mark behind the open page (`data-pill`) glides there from the page before. */
export function useGlide() {
  const list = useRef<HTMLUListElement>(null);
  const from = useRef<DOMRect | null>(null);
  const pathname = usePathname();
  useLayoutEffect(() => {
    const pill = list.current?.querySelector<HTMLElement>("[data-pill]");
    const to = pill?.getBoundingClientRect();
    const was = from.current;
    from.current = to?.width ? to : null;
    if (!pill || !to?.width || !was || (was.x === to.x && was.y === to.y) || calm()) return;
    const glide = document.createElement("span");
    glide.dataset.glide = "";
    glide.ariaHidden = "true";
    glide.style.setProperty("--from", `${was.x - to.x}px ${was.y - to.y}px`);
    pill.append(glide);
    const done = setTimeout(end, OVER);
    function end() {
      clearTimeout(done);
      glide.remove();
    }
    return end;
  }, [pathname]);
  return list;
}
