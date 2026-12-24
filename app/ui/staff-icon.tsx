import type { Metadata } from "next";

/** The name under the portal's icon on a phone. Short enough not to be cut off. */
export const STAFF_APP_NAME = "CCC Staff";

/**
 * Story 19.20: the staff portal's own tab and home screen icon, for the pages staff see and the sign-in page. Every
 * other page keeps the church's symbol (app/layout.tsx). Static files, so a tab never runs the app for its icon.
 * Story 19.21: from its icon the portal opens as its own app, without the browser's bar. On an iPhone that app has its own
 * cookies and the emailed link opens in Safari, so there people sign in with the code from the same email.
 * The status bar is `default`: the phone picks dark or light letters for the page's `theme-color`.
 */
export const staffAppMetadata: Metadata = {
  manifest: "/staff-app/manifest.webmanifest",
  icons: { icon: [{ url: "/staff-app/icon-32.png", sizes: "32x32", type: "image/png" }, { url: "/staff-app/icon.svg", type: "image/svg+xml" }], apple: "/staff-app/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: STAFF_APP_NAME, statusBarStyle: "default" },
  // Next.js writes only the newer name of `capable`; iPhones before iOS 17.4 know this one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

/** The icon on a page. The ring is seen only on a module's color (`--mark-ring`). The portal's name is beside it or in the link's label. */
export function StaffIcon({ size = 36 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small static SVG; nothing to resize.
  return <img src="/staff-app/icon.svg" alt="" width={size} height={size} className="shrink-0 rounded-[22.5%] shadow-[0_0_0_1.5px_var(--mark-ring)]" />;
}
