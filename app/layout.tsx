import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hiring dashboard · Christ Community Church",
  // Static files in public/, so a browser tab or a saved bookmark never runs the app for its icon.
  icons: { icon: [{ url: "/favicon.ico", sizes: "32x32" }, { url: "/icon.svg", type: "image/svg+xml" }], apple: "/apple-touch-icon.png" },
  robots: { index: false, follow: false, nocache: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
