"use client";

import { usePathname } from "next/navigation";
import { Component } from "react";
import { dissolveFrames, framesOf, outOfSight } from "./motion-dissolve";
import { calm, colorsOf, copyOf, OVER, paint, still } from "./motion-pictures";
import { sectionOf } from "@/components/menu/nav-items";

/**
 * Story 19.14: motion between staff pages (DESIGN.md "Motion"). One press is one soft change: what was there dissolves
 * into what comes, in place. The new page is underneath from the first moment and can be pressed and read; what
 * dissolves is only a picture. The times and easings are in `globals.css`. With reduced motion this does nothing at all.
 */

/** Blocks that join a page this soon after it came are the rest of it (Home arrives from the top down). */
const REST = 4000;

/** The section the frame has already turned to, at a press: it does not dissolve again when that page arrives. */
let turned: string | null = null;
export const frameTurned = (section: string | null) => void (turned = section);

const PAGES = "main,[data-pages]";
const elements = (nodes: Iterable<Node>) => [...nodes].filter((n): n is HTMLElement => n instanceof HTMLElement && !("leave" in n.dataset));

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
