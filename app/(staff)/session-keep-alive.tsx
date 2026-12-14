"use client";

import { useEffect } from "react";

/**
 * Pages cannot set cookies, so the session slides forward (E01-REQ-06) through
 * this request to the auth route, which refreshes the cookie at most hourly.
 */
export function SessionKeepAlive() {
  useEffect(() => {
    void fetch("/api/auth/get-session", { credentials: "same-origin", cache: "no-store" }).catch(() => {});
  }, []);
  return null;
}
