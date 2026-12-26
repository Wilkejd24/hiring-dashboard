"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { keepSessionDue, msUntilSessionSlides, SESSION_UPDATE_AGE_SECONDS, storedSessionDue } from "@/data/identity/session-times";

/**
 * Pages cannot set cookies, so the session slides forward (E01-REQ-06) through
 * this request to the auth route, which refreshes the cookie at most hourly.
 * Asked on a staff page load or a client-side navigation (retro A10) only once
 * the route would actually slide it, at most once an hour: before then it
 * changes nothing. The time is kept in the browser, so a new load knows it too.
 * Who may see a page does not depend on this: each request reads the session.
 */
export function SessionKeepAlive() {
  const pathname = usePathname();
  const dueAt = useRef(0);
  useEffect(() => {
    const store = () => window.localStorage;
    if (Date.now() < Math.max(dueAt.current, storedSessionDue(store, Date.now()))) return;
    void fetch("/api/auth/get-session", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        // Without a `Date` header (the local Worker sends none) the browser's clock stands in, never past the hour.
        const left = msUntilSessionSlides(await response.json(), response.headers.get("date") ?? new Date().toUTCString());
        dueAt.current = Date.now() + Math.min(left, SESSION_UPDATE_AGE_SECONDS * 1000);
        keepSessionDue(store, dueAt.current);
      })
      .catch(() => {});
  }, [pathname]);
  return null;
}
