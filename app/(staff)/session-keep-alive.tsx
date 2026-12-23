"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { msUntilSessionSlides } from "@/src/identity/session-times";

/**
 * Pages cannot set cookies, so the session slides forward (E01-REQ-06) through
 * this request to the auth route, which refreshes the cookie at most hourly.
 * Asked on every staff page load, and on a client-side navigation (retro A10)
 * once the route would actually slide it: before then it changes nothing.
 */
export function SessionKeepAlive() {
  const pathname = usePathname();
  const dueAt = useRef(0);
  useEffect(() => {
    if (Date.now() < dueAt.current) return;
    void fetch("/api/auth/get-session", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        dueAt.current = Date.now() + msUntilSessionSlides(await response.json(), response.headers.get("date"));
      })
      .catch(() => {});
  }, [pathname]);
  return null;
}
