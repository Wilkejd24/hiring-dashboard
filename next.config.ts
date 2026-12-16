import type { NextConfig } from "next";

/** Headers on every response the app renders (INV-3, INV-10). */
export const securityHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

/**
 * Framing (E13-REQ-11, D13-5). Every page refuses to be framed by another site
 * (`frame-ancestors 'self'`, plus `X-Frame-Options: SAMEORIGIN` for old
 * browsers); the same origin stays allowed because the staff document viewer
 * and the Settings > Website preview frame our own pages. The one exception is
 * `/embed/jobs`, the public open-positions list: only the church website
 * (and The Church Co's own editor and preview hosts) may frame it. It sends no
 * `X-Frame-Options`, which cannot name sites. `/files/<token>` keeps the
 * `Content-Security-Policy: sandbox` its route sets, so it gets only the
 * `X-Frame-Options` header here.
 */
export const EMBED_FRAME_ANCESTORS = [
  "'self'",
  "https://www.ccconbell.com",
  "https://ccconbell.com",
  "https://thechurchco.com",
  "https://*.thechurchco.com",
];
export const embedFramingHeaders = [{ key: "Content-Security-Policy", value: `frame-ancestors ${EMBED_FRAME_ANCESTORS.join(" ")}` }];
export const sameOriginFrameHeader = { key: "X-Frame-Options", value: "SAMEORIGIN" };
export const noFramingHeaders = [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }, sameOriginFrameHeader];

/** The applicant pages (`/my*`, AD-E4-2): private and never stored. */
export const applicantHeaders = [{ key: "Cache-Control", value: "private, no-store" }];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Add candidate sends an optional resume (up to 25 MB) with the form (E02-REQ-11).
    serverActions: { bodySizeLimit: "26mb" },
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // E13-REQ-11: every path but the embed and the file route refuses other sites' frames.
      { source: "/:path((?!embed/jobs/?$|files/).*)", headers: noFramingHeaders },
      { source: "/files/:path*", headers: [sameOriginFrameHeader] },
      { source: "/embed/jobs", headers: embedFramingHeaders },
      // INV-3, E04-REQ-21: the applicant's own pages are never cached or shared.
      { source: "/my", headers: applicantHeaders },
      { source: "/my/:path*", headers: applicantHeaders },
    ];
  },
};

export default nextConfig;
