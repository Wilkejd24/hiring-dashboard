"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "@/app/ui/avatar";
import Link from "@/app/ui/link";
import { button as buttonClass } from "@/app/ui/styles";
import type { Appearance } from "@/src/core/appearance";
import { AppearanceChoice } from "./appearance";
import { grow } from "./grow";
import { ChevronDown, ExternalLink } from "@/app/ui/icons";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled])";

/**
 * E07-REQ-95/98/99, E10-REQ-0201/0203. One menu, two places: the avatar in the
 * phone top bar, and from 760px the user block pinned to the foot of the
 * sidebar (avatar, name, a line). The panel holds name, that line and Sign
 * out; navigation lives in the sidebar and tab bar. Focus stays inside the
 * open panel, Escape closes it and focus returns to the button.
 */
export function HeaderMenu({
  userId,
  name,
  line,
  signOut,
  jobs,
  appearance,
}: {
  userId: string;
  name: string;
  /** Under the name: "Portal admin", or their address. */
  line: string;
  signOut: () => void | Promise<void>;
  /** Where the job listings are; null for someone who takes no part in hiring: no listings, no email alerts (story 19.1). */
  jobs: string | null;
  appearance: Appearance;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  // Story 19.27: it grows out of the picture or name that opened it.
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    grow(panel.current!, button.current, open ? "open" : "close", panel.current!.children);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
        return;
      }
      if (e.key !== "Tab" || !wrap.current) return;
      const els = [...wrap.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (els.length === 0) return;
      const first = els[0]!;
      const last = els[els.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (!wrap.current.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  return (
    <div ref={wrap} className="relative min-[760px]:fixed min-[760px]:bottom-0 min-[760px]:left-[env(safe-area-inset-left)] min-[760px]:z-30 min-[760px]:w-[232px] min-[760px]:border-t min-[760px]:border-(--frame-border) min-[760px]:bg-(--frame-bg) min-[760px]:p-3 min-[760px]:pb-[max(0.75rem,env(safe-area-inset-bottom))]" data-testid="header-menu">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="header-menu-panel"
        data-testid="header-menu-button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-(--frame-hover) focus-visible:outline-(--frame-focus) min-[760px]:h-auto min-[760px]:w-full min-[760px]:justify-start min-[760px]:gap-2.5 min-[760px]:rounded-(--radius) min-[760px]:p-1.5 min-[760px]:text-left"
      >
        <span className="sr-only">Menu</span>
        <Avatar name={name} id={userId} size={28} />
        <span aria-hidden="true" className="hidden min-w-0 flex-1 flex-col leading-tight min-[760px]:flex">
          <span className="truncate text-sm font-semibold text-(--frame-text)">{name}</span>
          <span className="truncate text-xs font-semibold text-(--frame-muted)">{line}</span>
        </span>
        <ChevronDown size={16} className="hidden text-(--frame-muted) min-[760px]:block" />
      </button>
      <div
        ref={panel}
        id="header-menu-panel"
        hidden={!open}
        className="ui-panel absolute right-0 top-full z-30 mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-(--radius-lg) border border-border bg-surface p-3 shadow-pop min-[760px]:inset-x-3 min-[760px]:bottom-full min-[760px]:top-auto min-[760px]:mb-2 min-[760px]:mt-0 min-[760px]:w-auto"
      >
        <p className="mb-3 px-2 text-sm text-text">
          {name} ·{" "}
          <span data-testid="app-role" className="text-[13px] font-semibold">
            {line}
          </span>
        </p>
        {jobs ? (
          <>
            <a
              href={jobs}
              target="_blank"
              rel="noopener"
              className="mb-2 flex min-h-11 items-center gap-2 rounded-(--radius) px-2 text-sm font-semibold text-text no-underline hover:bg-surface-subtle hover:no-underline min-[760px]:hidden"
            >
              <ExternalLink size={16} className="text-text-muted" />
              View job listings<span className="sr-only"> (opens in a new tab)</span>
            </a>
            <div className="mb-3 border-t border-divider min-[760px]:hidden" />
            <a
              href="/alerts"
              className="mb-2 flex min-h-11 items-center rounded-(--radius) px-2 text-sm font-semibold text-text no-underline hover:bg-surface-subtle hover:no-underline min-[760px]:min-h-9"
            >
              Email alerts
            </a>
          </>
        ) : null}
        <Link
          href="/getting-started"
          onClick={() => setOpen(false)}
          className="mb-2 flex min-h-11 items-center rounded-(--radius) px-2 text-sm font-semibold text-text no-underline hover:bg-surface-subtle hover:no-underline min-[760px]:min-h-9"
        >
          Getting started
        </Link>
        <AppearanceChoice fromServer={appearance} />
        <form action={signOut}>
          <button type="submit" className={`${buttonClass({ variant: "secondary" })} w-full`}>
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
