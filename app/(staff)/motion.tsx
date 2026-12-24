"use client";

import { usePathname } from "next/navigation";
import { Component, useLayoutEffect, useRef } from "react";

/**
 * Story 19.14: motion between staff pages (DESIGN.md "Motion"). One press is one soft change: what was there dissolves
 * into what comes, in place. The new page is underneath from the first moment and can be pressed and read; what
 * dissolves is only a picture. The times and easings are in `globals.css`. With reduced motion this does nothing at all.
 */

/** A little over the longest time in `globals.css`: marks and copies are gone by then. */
const OVER = 300;
/** Blocks that join a page this soon after it came are the rest of it (Home arrives from the top down). */
const REST = 4000;
/** A page that comes within this time takes over from the old one directly. After it, the loading screen shows. */
const HOLD = 700;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What asks the server for a file, and a canvas, whose copy is blank. A picture already on the screen is drawn instead. */
const FILES = "iframe,object,embed,video,audio,img,image,canvas";

/**
 * A copy never asks for a file again: opening a candidate's document or a receipt is logged as someone viewing it.
 * It is made in a document that loads nothing, and files are drawings or empty boxes of their size before it joins the page.
 */
function copyOf(el: HTMLElement) {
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

/** Not for people: a picture of what was there. No id, name or label of its own, so nothing finds it twice. */
function still(copy: HTMLElement) {
  copy.inert = true;
  copy.ariaHidden = "true";
  copy.dataset.leave ??= "";
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) for (const name of ["id", "name", "data-testid", "role", "aria-live", "aria-label", "aria-busy"]) el.removeAttribute(name);
  if (!copy.dataset.leave) setTimeout(() => copy.remove(), OVER);
  return copy;
}

/** Over the page, where the thing itself was. */
function pin(copy: HTMLElement, { left, top, width, height }: { left: number; top: number; width: number; height?: number }) {
  Object.assign(copy.style, { position: "fixed", margin: 0, left: `${left}px`, top: `${top}px`, width: `${width}px`, height: height === undefined ? "" : `${height}px` });
  document.querySelector("[data-staff]")?.append(still(copy));
}

/** Lets go of something that was held: it dissolves from here. */
function release(held: HTMLElement) {
  if (held.dataset.leave !== "hold") return;
  held.dataset.leave = "";
  setTimeout(() => held.remove(), OVER);
}

const PAGES = "main,[data-pages]";
const elements = (nodes: Iterable<Node>) => [...nodes].filter((n): n is HTMLElement => n instanceof HTMLElement && !("leave" in n.dataset));
/** The colors in use where `el` is: they change with the module at once, and the picture keeps the old ones. */
function colorsOf(el: Element) {
  const style = getComputedStyle(el);
  const names = document.querySelector('[data-testid="section-colors"]')?.textContent?.match(/--[\w-]+(?=:)/g) ?? [];
  return [...new Set(names)].map((name) => [name, style.getPropertyValue(name)] as const);
}
const paint = (el: HTMLElement, colors: ReturnType<typeof colorsOf>) => colors.forEach(([name, value]) => el.style.setProperty(name, value));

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
  frames: { of: HTMLElement; copy: HTMLElement; scroll: number }[] = [];
  moved = false;
  colors: ReturnType<typeof colorsOf> = [];
  spots = new Map<Element, ReturnType<typeof spot>>();
  scrolled = 0;
  loading?: HTMLElement;
  held?: HTMLElement;
  came = 0;

  getSnapshotBeforeUpdate(before: { path: string }) {
    if (before.path === this.props.path || calm()) return null;
    this.moved = true;
    this.scrolled = scrollY;
    const root = document.querySelector("[data-staff]")!;
    this.colors = colorsOf(root);
    this.spots = new Map([...root.querySelectorAll(PAGES)].flatMap((pages) => [...pages.children].map((el) => [el, spot(el)] as const)));
    this.frames = [...root.querySelectorAll<HTMLElement>("[data-frame]")]
      .filter((el) => !el.closest("[data-leave]") && el.offsetWidth)
      .map((el) => {
        const copy = copyOf(el);
        paint(copy, colorsOf(el));
        return { of: el, copy, scroll: el.querySelector(".overflow-y-auto")?.scrollTop ?? 0 };
      });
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
    if (moved) this.frame();

    const loaded = !moved && !!this.loading && gone.some(({ n }) => n === this.loading);
    if (moved || loaded) {
      this.came = performance.now();
      const old = gone.filter(({ n, in: pages }) => this.spots.has(n) && pages.isConnected && pages.matches(PAGES));
      this.loading = added.flatMap((n) => [n, ...n.querySelectorAll<HTMLElement>('[aria-busy="true"]')]).find((n) => n.ariaBusy === "true" && n.parentElement?.matches(PAGES));
      // Still the page from before on top: it goes straight to what is there now, and nobody saw what was between.
      if (this.held?.dataset.leave !== "hold") this.held = old.length ? this.picture(old) : undefined;
      const { held, loading } = this;
      if (held && loading) setTimeout(() => (this.held === held ? release(held) : undefined), HOLD);
      else if (held) release(held);
      if (loading) this.spots.set(loading, spot(loading));
      return;
    }
    const fade = (part: HTMLElement) => {
      part.dataset.enter = "";
      setTimeout(() => delete part.dataset.enter, OVER);
    };
    if (performance.now() - this.came < REST) added.filter((n) => n.parentElement?.parentElement?.matches(PAGES)).forEach(fade);
    for (const { n, in: from, next } of gone) {
      // A part that was still loading has no words. What takes its place fades in there.
      if (from.isConnected && from.closest("main") && !n.textContent!.trim()) {
        const parts = added.filter((el) => el.parentElement === from);
        (parts.length ? parts : [from]).forEach(fade);
      }
      const kind = [".ui-menu", ".ui-toast"].find((k) => n.matches(k));
      // Another one in its place shows itself.
      if (kind && from.isConnected && !from.querySelector(kind)) from.insertBefore(still(copyOf(n)), next?.parentNode === from ? next : null);
    }
  }

  /** The menu and the bars dissolve from how they were to how they are. */
  frame() {
    document.querySelectorAll("[data-leave][data-frame]").forEach((el) => el.remove());
    for (const { of, copy, scroll } of this.frames) {
      if (!of.offsetWidth) continue;
      copy.style.zIndex = copy.matches("aside") ? "15" : copy.matches("header") ? "20" : "30";
      // Where it is now: the page may start at another height, and going back scrolls just before the browser paints.
      pin(copy, of.getBoundingClientRect());
      requestAnimationFrame(() => (copy.style.top = `${of.getBoundingClientRect().top}px`));
      const list = copy.querySelector(".overflow-y-auto");
      if (list) list.scrollTop = scroll;
    }
    this.frames = [];
  }

  /**
   * What was on the page, kept where it was, on its own ground. It is the page itself, which React is done with, so its
   * pictures are not asked for again. A frame would be, and is left out.
   */
  picture(old: { n: HTMLElement; in: HTMLElement }[]) {
    const pages = old[0]!.in;
    const main = pages.closest("main")!;
    const at = old.map(({ n }) => this.spots.get(n)!);
    const area = (pages === main ? main.parentElement! : pages).getBoundingClientRect();
    const bar = document.querySelector("header[data-frame]")?.getBoundingClientRect().bottom ?? 0;
    // Under the top bar. A page inside a page (Settings) leaves what is around it alone.
    const top = Math.max(bar, pages === main ? main.getBoundingClientRect().top : Math.min(...at.map((a) => a.top)) - this.scrolled);
    const held = document.createElement("div");
    held.className = "bg-bg";
    held.dataset.leave = "hold";
    paint(held, this.colors);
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
    this.scrolled = scrollY;
    // The top bar can move up with that scroll: no gap under it.
    requestAnimationFrame(() => {
      const up = top - (document.querySelector("header[data-frame]")?.getBoundingClientRect().bottom ?? top);
      if (pages !== main || up <= 0) return;
      held.style.top = `${top - up}px`;
      old.forEach(({ n }) => (n.style.top = `${parseFloat(n.style.top) + up}px`));
    });
    Object.assign(held.style, { position: "fixed", zIndex: 10, left: `${area.left}px`, top: `${top}px`, width: `${area.width}px`, bottom: 0, overflow: "hidden" });
    // Under one that is still going.
    const root = document.querySelector("[data-staff]")!;
    root.insertBefore(still(held), root.querySelector(":scope > [data-leave]:not([data-frame])"));
    return held;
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
    };
  }, []);
  return <span ref={mark} hidden />;
}
