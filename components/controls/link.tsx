"use client";

import NextLink, { useLinkStatus } from "next/link";
import { useEffect, useState, type ComponentProps, type MouseEvent, type TouchEvent } from "react";
import { pageChangeEnded, pageChangeRefusedOffline, pageChangeStarted, usePageChange } from "@/components/page-changes/page-change";

/**
 * `next/link` that prefetches only on intent. Next's default prefetches every link as it scrolls into view, so one
 * view of a list started dozens of Worker runs for pages nobody opened. Here a link turns prefetching on when the
 * pointer moves onto it or a finger touches it (Next's own "prefetch on hover" pattern). `prefetch={false}` keeps it
 * off for good (a link whose prefetch must not happen at all). Every link in `app/` comes from here (eslint.config.mjs).
 */
export default function Link({ prefetch, onMouseEnter, onTouchStart, onClick, children, ...props }: ComponentProps<typeof NextLink>) {
  const [intent, setIntent] = useState(false);
  return (
    <NextLink
      {...props}
      prefetch={intent ? (prefetch ?? null) : false}
      onMouseEnter={(event: MouseEvent<HTMLAnchorElement>) => {
        onMouseEnter?.(event);
        setIntent(true);
      }}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event);
        // A new tab or window, or a file, is the browser's own business.
        const link = event.currentTarget;
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
        if (navigator.onLine) return;
        event.preventDefault();
        pageChangeRefusedOffline();
      }}
      onTouchStart={(event: TouchEvent<HTMLAnchorElement>) => {
        onTouchStart?.(event);
        setIntent(true);
      }}
    >
      {children}
      <Pending to={typeof props.href === "string" ? props.href : (props.href.pathname ?? "")} />
    </NextLink>
  );
}

/**
 * Story 19.12: tells page-change.ts while this link's page is on its way, and after a moment draws a small spinner in
 * the link, so a slow or lost answer never looks like a press that did nothing.
 */
function Pending({ to }: { to: string }) {
  const { pending } = useLinkStatus();
  const [me] = useState(() => ({}));
  useEffect(() => {
    if (!pending) return;
    pageChangeStarted(me, to);
    return () => pageChangeEnded(me);
  }, [pending, me, to]);
  const { waiting } = usePageChange();
  return pending && waiting ? <span aria-hidden="true" data-testid="link-working" className="ui-working" /> : null;
}
