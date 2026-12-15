import type { NextConfig } from "next";

/** Headers on every response the app renders (INV-3, INV-10). */
export const securityHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
];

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
      // INV-3, E04-REQ-21: the applicant's own pages are never cached or shared.
      { source: "/my", headers: applicantHeaders },
      { source: "/my/:path*", headers: applicantHeaders },
    ];
  },
};

export default nextConfig;
