"use client";

import { usePathname } from "next/navigation";
import { Component, useLayoutEffect, useRef } from "react";
import { sectionOf } from "./nav-items";
import { holdUntilDrawn, whenDrawn } from "./when-drawn";

/**
 * Story 19.14: motion between staff pages (DESIGN.md "Motion"). One press is one soft change: what was there dissolves
 * into what comes, in place. The new page is underneath from the first moment and can be pressed and read; what
 * dissolves is only a picture. The times and easings are in `globals.css`. With reduced motion this does nothing at all.
 */

/** A little over the longest time in `globals.css`: marks and copies are gone by then. */
const OVER = 300;
/** Blocks that join a page this soon after it came are the rest of it (Home arrives from the top down). */
const REST = 4000;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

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
function still(copy: HTMLElement) {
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
function pin(copy: HTMLElement, { left, top, width, height }: { left: number; top: number; width: number; height?: number }) {
  Object.assign(copy.style, { position: "fixed", margin: 0, left: `${left}px`, top: `${top}px`, width: `${width}px`, height: height === undefined ? "" : `${height}px` });
  document.querySelector("[data-staff]")?.append(still(copy));
}

/** The frame's parts on screen, as they look now. */
function framesOf(root: ParentNode) {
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
function dissolveFrames(frames: ReturnType<typeof framesOf>, stays = false) {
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

/** The section the frame has already turned to, at a press: it does not dissolve again when that page arrives. */
let turned: string | null = null;
export const frameTurned = (section: string | null) => void (turned = section);

/** Story 19.12: the frame alone dissolves. Measured and copied now; the function that comes back puts the copies there. */
export function frameDissolves() {
  if (calm()) return () => {};
  const frames = framesOf(document.querySelector("[data-staff]")!);
  return () => dissolveFrames(frames, true);
}

const PAGES = "main,[data-pages]";
/** What lies below the window, a little further down so that no edge moves into sight. The rows of a table set its columns, so those stay. */
function outOfSight(el: Element): Element[] {
  if (el.matches("table,svg")) return [];
  return [...el.children].flatMap((part) => {
    const { top, bottom } = part.getBoundingClientRect();
    return top > innerHeight + 80 ? [part] : bottom > innerHeight + 80 ? outOfSight(part) : [];
  });
}
const elements = (nodes: Iterable<Node>) => [...nodes].filter((n): n is HTMLElement => n instanceof HTMLElement && !("leave" in n.dataset));
/** The colors in use where `el` is: they change with the module at once, and the picture keeps the old ones. */
export function colorsOf(el: Element) {
  const style = getComputedStyle(el);
  const names = document.querySelector('[data-testid="section-colors"]')?.textContent?.match(/--[\w-]+(?=:)/g) ?? [];
  return [...new Set(names)].map((name) => [name, style.getPropertyValue(name)] as const);
}
export const paint = (el: HTMLElement, colors: ReturnType<typeof colorsOf>) => colors.forEach(([name, value]) => el.style.setProperty(name, value));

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

/** Where a page's parts were, from the top of the document. */
const spot = (el: Element) => {
  const { left, top, width } = el.getBoundingClientRect();
  return { left, top: top + scrollY, width };
};

export function PageMotion() {
  return <Watch path={usePathname()} />;
}

/** A class for one thing hooks can't do: look at the page in the moment before React changes it. */
class Watch extends Component<{ path: string }> {
  watch?: MutationObserver;
  /** The menu, the top bar and the tab bar as they were, until the change is on the page. */
  frames: ReturnType<typeof framesOf> = [];
  moved = false;
  held = false;
  colors: ReturnType<typeof colorsOf> = [];
  spots = new Map<Element, ReturnType<typeof spot>>();
  scrolled = 0;
  below: Element[] = [];
  /** Never yet: the first page is simply there. */
  came = -Infinity;

  getSnapshotBeforeUpdate(before: { path: string }) {
    if (before.path === this.props.path || calm()) return null;
    // Over a held picture (story 19.12) the page itself has dissolved at the press; only the menu and the bars are left.
    this.held = !!document.querySelector("[data-held]");
    this.moved = true;
    this.scrolled = scrollY;
    const root = document.querySelector("[data-staff]")!;
    this.colors = colorsOf(root);
    this.spots = new Map([...root.querySelectorAll(PAGES)].flatMap((pages) => [...pages.children].map((el) => [el, spot(el)] as const)));
    // A long list would be laid out and drawn once more only to go.
    this.below = [...root.querySelectorAll("main")].flatMap(outOfSight);
    this.frames = turned === sectionOf(this.props.path) && sectionOf(before.path) !== turned ? [] : framesOf(root);
    turned = null;
    return null;
  }

  componentDidUpdate() {
    // React wants this beside getSnapshotBeforeUpdate. The observer does the rest, once the page is whole.
  }

  componentDidMount() {
    // Called once React is done and before the browser paints.
    this.watch = new MutationObserver((records) => this.changed(records));
    this.watch.observe(document.querySelector("[data-staff]")!, { childList: true, subtree: true });
  }

  componentWillUnmount() {
    this.watch?.disconnect();
  }

  changed(records: MutationRecord[]) {
    if (calm()) return;
    const { moved } = this;
    this.moved = false;
    const added = records.flatMap((r) => elements(r.addedNodes)).filter((n) => n.isConnected);
    const gone = records.flatMap((r) => elements(r.removedNodes).map((n) => ({ n, in: r.target as HTMLElement, next: r.nextSibling }))).filter(({ n }) => !n.isConnected);
    if (moved) {
      dissolveFrames(this.frames);
      this.frames = [];
      // No second motion after a picture, for the parts that come after it either.
      this.came = this.held ? -Infinity : performance.now();
      if (this.held) {
        this.below = [];
        return;
      }
      const old = gone.filter(({ n, in: pages }) => this.spots.has(n) && pages.isConnected && pages.matches(PAGES));
      if (old.length) this.picture(old);
      this.below = [];
      return;
    }
    const fade = (part: HTMLElement) => {
      part.dataset.enter = "";
      setTimeout(() => delete part.dataset.enter, OVER);
    };
    const late = performance.now() - this.came < REST;
    if (late) added.filter((n) => n.parentElement?.parentElement?.matches(PAGES)).forEach(fade);
    for (const { n, in: from, next } of gone) {
      // A part that was still loading has no words. What takes its place fades in there.
      if (late && from.isConnected && from.closest("main") && !n.textContent!.trim()) {
        const parts = added.filter((el) => el.parentElement === from);
        (parts.length ? parts : [from]).forEach(fade);
      }
      const kind = [".ui-menu", ".ui-toast"].find((k) => n.matches(k));
      // Another one in its place shows itself.
      if (kind && from.isConnected && !from.querySelector(kind)) from.insertBefore(still(copyOf(n)), next?.parentNode === from ? next : null);
    }
  }

  /**
   * What was on the page, kept where it was, on its own ground. It is the page itself, which React is done with, so its
   * pictures are not asked for again. A frame would be, and is left out.
   */
  picture(old: { n: HTMLElement; in: HTMLElement }[]) {
    const pages = old[0]!.in;
    const main = pages.closest("main")!;
    const at = old.map(({ n }) => this.spots.get(n)!);
    // Opened from its icon on a phone, what is around `main` has no box of its own.
    const around = pages === main ? main.parentElement! : pages;
    const area = (around.offsetWidth ? around : document.querySelector("[data-staff]")!).getBoundingClientRect();
    const bar = document.querySelector("header[data-frame]")?.getBoundingClientRect().bottom ?? 0;
    // Under the top bar. A page inside a page (Settings) leaves what is around it alone.
    const top = Math.max(bar, pages === main ? main.getBoundingClientRect().top : Math.min(...at.map((a) => a.top)) - this.scrolled);
    const held = document.createElement("div");
    held.className = "bg-bg";
    paint(held, this.colors);
    // Only what React has let go of.
    this.below.forEach((part) => !part.isConnected && part.remove());
    old.forEach(({ n }, i) => {
      n.querySelectorAll("iframe,object,embed,video,audio").forEach((file) => {
        const box = document.createElement("span");
        box.className = file.className;
        box.style.display = "block";
        file.replaceWith(box);
      });
      Object.assign(n.style, { position: "absolute", margin: 0, left: `${at[i]!.left - area.left}px`, top: `${at[i]!.top - this.scrolled - top}px`, width: `${at[i]!.width}px` });
      held.append(n);
    });
    // The top bar can move up with that scroll: no gap under it.
    requestAnimationFrame(() => {
      const up = bar - (document.querySelector("header[data-frame]")?.getBoundingClientRect().bottom ?? bar);
      if (pages !== main || up <= 0) return;
      held.style.top = `${top - up}px`;
      old.forEach(({ n }) => (n.style.top = `${parseFloat(n.style.top) + up}px`));
    });
    Object.assign(held.style, { position: "fixed", zIndex: 10, left: `${area.left}px`, top: `${top}px`, width: `${area.width}px`, bottom: 0, overflow: "hidden" });
    // Under one that is still going.
    const root = document.querySelector("[data-staff]")!;
    root.insertBefore(still(held), root.querySelector(":scope > [data-leave]:not([data-frame])"));
  }

  render() {
    return null;
  }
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
      if (dialog.dataset.from !== undefined) {
        copy.dataset.from = "";
        copy.style.transformOrigin = dialog.style.transformOrigin;
      }
    };
  }, []);
  return <span ref={mark} hidden />;
}
