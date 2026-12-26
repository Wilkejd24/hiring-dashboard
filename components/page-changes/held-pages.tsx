"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { GIVE_UP_MS, pageChangeEnded, pageChangeRefusedOffline, pageChangeStarted, subscribePageChange } from "@/components/page-changes/page-change";
import { framePath } from "./frame-path";
import { frameTurned } from "@/components/motion/motion";
import { frameDissolves, pageDissolves } from "@/components/motion/motion-dissolve";
import { paint } from "@/components/motion/motion-pictures";
import { sectionOf } from "@/components/menu/nav-items";
import { isDark, LOADING, PRESSABLE, pictureOf, sameIn } from "./held-picture";
import { drop, dropCount, forget, keep, pictureFor, preview, type Picture } from "./held-store";

/**
 * Story 19.12: a menu page someone has been on shows at once when they go back to it. What is kept is a picture of it,
 * not its data: the page is asked for as ever, so every read, permission check and log line happens as before, and the
 * picture is taken away when the answer is on screen. In the picture, links work; anything else waits for the page, and
 * a press is then done for the person if the same thing is there unchanged.
 *
 * Kept in this tab's memory only, for five minutes, and dropped by anything that may change something (any request that
 * is not a read), by another person, by leaving the portal's frame, and by a full load.
 */
const HELD = new Set([
  "/", "/today", "/roles", "/keep-in-mind", "/my-tasks", "/onboarding",
  "/receipts", "/receipts/mileage", "/receipts/spending", "/receipts/finance",
  "/communications", "/communications/calendar", "/communications/requests",
  "/settings",
]);
const UPDATING_AFTER_MS = 1000;
/** A press is done for the person only this soon after it: later they may have looked away or thought again. */
const PRESS_KEEPS_MS = 2000;

let watching = false;
let owner: string | null = null;
/** Anything that is not a read may change what a picture shows: a save, a hand-in, signing out. */
function watchForChanges() {
  if (watching) return;
  watching = true;
  const reads = (method: string) => ["GET", "HEAD"].includes(method.toUpperCase());
  const fetch = window.fetch;
  window.fetch = (input, init) => {
    if (!reads(init?.method ?? (input instanceof Request ? input.method : "GET"))) drop();
    return fetch.call(window, input, init);
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, ...rest: unknown[]) {
    if (!reads(method)) drop();
    return (open as (...args: unknown[]) => void).call(this, method, ...rest);
  } as typeof open;
}

export function HeldPages({ userId }: { userId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (owner !== userId) drop();
    owner = userId;
    watchForChanges();
    let shown: { to: string; close: (real?: boolean) => void } | null = null;
    /** The address last asked for. */
    let asked: string | null = null;
    /** A press was called off: the frame dissolves back, unless another press follows at once. */
    let calledOff: { asked: string | null } | null = null;
    /** A link pressed in a picture: the page change it starts is told from here, until that page is here. */
    let pictured: { from: string } | null = null;
    /** When the page on screen was asked for: an old one is not kept longer for being looked at. */
    let read = { path: here.current, at: Date.now(), drops: dropCount() };

    const show = (to: string, held: Picture) => {
      const root = document.querySelector<HTMLElement>("[data-staff]");
      const main = root?.querySelector("main");
      if (!root || !main) return;
      const from = here.current;
      const box = main.getBoundingClientRect();
      const bar = Math.max(0, document.querySelector("header[data-frame]")?.getBoundingClientRect().bottom ?? 0);

      const over = document.createElement("div");
      over.dataset.held = to;
      over.ariaHidden = "true";
      over.className = "bg-bg";
      paint(over, held.colors);
      Object.assign(over.style, { position: "fixed", zIndex: "10", left: `${box.left}px`, width: `${box.width}px`, top: `${bar}px`, bottom: "0", overflowY: "auto" });
      over.append(held.page);
      const updating = document.createElement("p");
      updating.setAttribute("role", "status");
      updating.className = "fixed left-1/2 z-10 -translate-x-1/2 rounded-full border border-border bg-surface px-3 py-1 text-sm text-text-muted shadow-card";
      updating.style.top = `${bar + 8}px`;

      /** The last thing pressed that had to wait. */
      let waited: Element | null = null;
      let forgetPress: ReturnType<typeof setTimeout> | undefined;
      const unpress = () => {
        clearTimeout(forgetPress);
        waited = null;
        held.page.querySelectorAll(".ui-working").forEach((ring) => ring.remove());
      };
      over.addEventListener("click", (event) => {
        const pressed = event.target as HTMLElement;
        const link = pressed.closest("a");
        const href = link?.getAttribute("href");
        // A new tab or a file is the browser's own business.
        if (link && href && ((link.target && link.target !== "_self") || link.hasAttribute("download"))) return;
        event.preventDefault();
        if (link && href?.startsWith("/")) {
          if (!navigator.onLine) return pageChangeRefusedOffline();
          close();
          if (href.split(/[?#]/)[0] !== from) {
            pictured = { from };
            pageChangeStarted(pictured, href);
          }
          router.push(href);
          return;
        }
        // It acts on what is shown, so it waits for the page: said on the thing pressed, not swallowed.
        const thing = pressed.closest<HTMLElement>(`${PRESSABLE},label,input,select,textarea`);
        if (!thing) return;
        unpress();
        waited = thing.matches(PRESSABLE) ? thing : null;
        thing.insertAdjacentHTML("beforeend", '<span class="ui-working"></span>');
        forgetPress = setTimeout(unpress, PRESS_KEEPS_MS);
      });
      // Nothing can be typed into a picture, where it would be lost.
      over.addEventListener("mousedown", (event) => event.target !== over && event.preventDefault());

      // The picture is in its own section's colors.
      preview(to);
      main.inert = true;
      root.append(over);
      const later = setTimeout(() => {
        updating.textContent = "Updating…";
        root.append(updating);
      }, UPDATING_AFTER_MS);

      let gone = false;
      /** `real`: the page asked for is on screen under the picture. */
      const close = (real = false) => {
        if (gone) return;
        gone = true;
        clearTimeout(later);
        clearTimeout(tired);
        watch.disconnect();
        const scrolled = over.scrollTop;
        const press = waited;
        unpress();
        // Back to the colors of where one is: after arriving those are the same.
        preview(null);
        over.remove();
        updating.remove();
        main.inert = false;
        shown = null;
        if (!real) return;
        // Where the picture had been scrolled to, the page now is.
        if (scrolled) window.scrollTo({ top: scrolled, behavior: "instant" });
        if (press) sameIn(main, press)?.click();
      };
      // The answer may be the page, or somewhere else (signed out, moved on): either way, what is real is shown.
      const arrived = () => {
        if (window.location.pathname === from) return;
        const there = window.location.pathname === to;
        if (!there) forget(to);
        else if (main.querySelector(LOADING)) return;
        close(there);
      };
      const watch = new MutationObserver(arrived);
      watch.observe(root, { childList: true, subtree: true });
      // No answer: the picture does not stay as if it were current.
      const tired = setTimeout(() => {
        forget(to);
        close();
      }, GIVE_UP_MS);
      shown = { to, close };
    };

    const stop = subscribePageChange((change) => {
      const to = change.to;
      // Does this press turn the frame to another section (story 19.12)? It dissolves once, now.
      const on = window.location.pathname;
      // The last press ended only because this one began: the frame still wears that one's colors.
      if (calledOff) asked = calledOff.asked;
      calledOff = null;
      const turns = sectionOf(framePath(on, to)) !== sectionOf(framePath(on, asked));
      if (to === null) {
        const off = { asked };
        calledOff = off;
        const back = turns ? frameDissolves() : null;
        queueMicrotask(() => {
          if (calledOff !== off) return;
          calledOff = null;
          if (turns) frameTurned(null);
          back?.();
        });
      }
      asked = to;
      if (turns && to) frameTurned(sectionOf(framePath(on, to)));
      // Said again after a moment, to show a spinner: the picture on screen stays as it is.
      if (!to || to === here.current || shown?.to === to) {
        if (turns && to) frameDissolves()();
        return;
      }
      // Over another picture the frame still wears its colors: the page under it was kept at the first press.
      const covered = !!shown;
      const from = here.current;
      const main = document.querySelector<HTMLElement>("[data-staff] main");
      const held = pictureFor(to);
      // Light has turned dark, or the other way: an old picture is not shown.
      const fits = held?.dark === isDark();
      // From what was seen last, which is a picture when presses follow each other quickly.
      const dissolve = main && (shown || fits) ? pageDissolves(document.querySelector<HTMLElement>("[data-held] > *") ?? main) : turns ? frameDissolves() : null;
      shown?.close();
      if (read.path !== from) read = { path: from, at: Date.now(), drops: dropCount() };
      if (!covered && main && HELD.has(from) && !window.location.search && read.drops === dropCount()) {
        const picture = pictureOf(main);
        if (picture) keep(from, picture, read.at);
      }
      if (held && fits) show(to, held);
      dissolve?.();
    });
    const arrivedAt = new MutationObserver(() => {
      if (pictured && window.location.pathname !== pictured.from) {
        pageChangeEnded(pictured);
        pictured = null;
      }
      if (read.path !== window.location.pathname) read = { path: window.location.pathname, at: Date.now(), drops: dropCount() };
    });
    arrivedAt.observe(document.querySelector("[data-staff]")!, { childList: true, subtree: true });
    const back = () => shown?.close();
    window.addEventListener("popstate", back);
    return () => {
      stop();
      arrivedAt.disconnect();
      window.removeEventListener("popstate", back);
      shown?.close();
      // The frame is gone (signed out, say): so is everything kept.
      drop();
    };
  }, [userId, router]);

  return null;
}
