"use client";

import { useEffect } from "react";
import { CHURCH } from "@/data/core/church";
import { hostOf, normalizeSource, sourceFromReferrer } from "@/data/hiring/sources";

/** E13-REQ-01: the one sessionStorage key (per tab; no cookie, no third-party script). */
export const SOURCE_STORAGE_KEY = "ccc.applySource";

/** The stored source for the application form, or "" when there is none or storage is unavailable. */
export function readStoredSource(): string {
  try {
    return normalizeSource(window.sessionStorage.getItem(SOURCE_STORAGE_KEY));
  } catch {
    return "";
  }
}

/**
 * E13-REQ-01, 02: renders nothing. On load it keeps the page's `source` (or
 * `utm_source`) in this tab's sessionStorage; with none in the URL and none
 * stored, it maps the referring site to a known source. The raw referrer is
 * never stored or sent.
 */
export function SourceCapture() {
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = normalizeSource(params.get("source")) || normalizeSource(params.get("utm_source"));
      if (fromUrl) {
        window.sessionStorage.setItem(SOURCE_STORAGE_KEY, fromUrl);
        return;
      }
      if (window.sessionStorage.getItem(SOURCE_STORAGE_KEY)) return;
      const fromReferrer = sourceFromReferrer(document.referrer, hostOf(CHURCH.website));
      if (fromReferrer) window.sessionStorage.setItem(SOURCE_STORAGE_KEY, fromReferrer);
    } catch {
      // Storage can be blocked (private mode); the application still goes through without a source.
    }
  }, []);
  return null;
}
