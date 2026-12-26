import type { NextConfig } from "next";

/**
 * INV-3 (narrowed, E12-REQ-10): every response says noindex, except the pages
 * search engines may index: `/jobs`, a job page `/jobs/<id>`, the share images
 * under `/jobs` and `/sitemap.xml`. `/jobs/<id>/apply`, `/embed/jobs`, `/my`,
 * `/roles`, files, APIs and everything else keep it.
 */
export const noindexHeader = { key: "X-Robots-Tag", value: "noindex, nofollow" };
export const INDEXABLE_PATHS = "jobs/?$|jobs/[^/]+/?$|jobs/[^/]+/opengraph-image/?$|sitemap\\.xml$";

/** Headers on every response the app renders (INV-3, INV-10), apart from the robots header above. */
export const securityHeaders = [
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
  // Kept out of Next's server chunks so the Worker build bundles each once (Next copied them per page and per route).
  serverExternalPackages: ["unpdf", "pdf-lib", "mammoth", "@anthropic-ai/sdk", "resend", "zod", "drizzle-orm", "better-auth", "kysely"],
  experimental: {
    // Add candidate sends an optional resume (up to 25 MB) with the form (E02-REQ-11).
    serverActions: { bodySizeLimit: "26mb" },
  },
  // Story 19.22: "Who can use it" is gone; an old link opens the module's settings.
  async redirects() {
    return [
      { source: "/settings/receipts/access", destination: "/settings/receipts/accounts", permanent: false },
      { source: "/settings/communications/access", destination: "/settings/communications/places", permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: `/:path((?!${INDEXABLE_PATHS}).*)`, headers: [noindexHeader] },
      // E13-REQ-11: every path but the embed and the file route refuses other sites' frames.
      // A receipt's file and a request's attachment send their own, with these framing rules in it (data/http/file-policy.ts).
      { source: "/:path((?!embed/jobs/?$|files/|communications/requests/files/|receipts/files/|receipts/finance/files/).*)", headers: noFramingHeaders },
      { source: "/files/:path*", headers: [sameOriginFrameHeader] },
      { source: "/embed/jobs", headers: embedFramingHeaders },
      // INV-3, E04-REQ-21: the applicant's own pages are never cached or shared.
      { source: "/my", headers: applicantHeaders },
      { source: "/my/:path*", headers: applicantHeaders },
    ];
  },
};

export default nextConfig;
