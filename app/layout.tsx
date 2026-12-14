import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hiring dashboard · Christ Community Church",
  robots: { index: false, follow: false, nocache: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
