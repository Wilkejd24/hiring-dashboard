"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Pages cannot set cookies, so the session slides forward (E01-REQ-06) through
 * this request to the auth route, which refreshes the cookie at most hourly.
 * Runs on every staff page load and every client-side navigation (retro A10).
 */
export function SessionKeepAlive() {
  const pathname = usePathname();
  useEffect(() => {
    void fetch("/api/auth/get-session", { credentials: "same-origin", cache: "no-store" }).catch(() => {});
  }, [pathname]);
  return null;
}
