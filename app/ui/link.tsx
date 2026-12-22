"use client";

import NextLink from "next/link";
import { useState, type ComponentProps, type MouseEvent, type TouchEvent } from "react";

/**
 * `next/link` that prefetches only on intent. Next's default prefetches every link as it scrolls into view, so one
 * view of a list started dozens of Worker runs for pages nobody opened. Here a link turns prefetching on when the
 * pointer moves onto it or a finger touches it (Next's own "prefetch on hover" pattern). `prefetch={false}` keeps it
 * off for good (a link whose prefetch must not happen at all). Every link in `app/` comes from here (eslint.config.mjs).
 */
export default function Link({ prefetch, onMouseEnter, onTouchStart, ...props }: ComponentProps<typeof NextLink>) {
  const [intent, setIntent] = useState(false);
  return (
    <NextLink
      {...props}
      prefetch={intent ? (prefetch ?? null) : false}
      onMouseEnter={(event: MouseEvent<HTMLAnchorElement>) => {
        onMouseEnter?.(event);
        setIntent(true);
      }}
      onTouchStart={(event: TouchEvent<HTMLAnchorElement>) => {
        onTouchStart?.(event);
        setIntent(true);
      }}
    />
  );
}
