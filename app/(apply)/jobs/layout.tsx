import type { Metadata } from "next";
import Link from "@/app/ui/link";
import { ShieldMark } from "../../(staff)/sidebar";
import { SourceCapture } from "./source-capture";

// INV-3 (narrowed, E12-REQ-10): the root layout says noindex; the careers pages are the ones search engines may index.
// A job that is not listed overrides this in its not-found.tsx; the application page (`/jobs/<id>/apply`, story 15.1) sets noindex itself.
export const metadata: Metadata = { robots: { index: true, follow: true } };

/**
 * E11-REQ-11: the careers pages' frame, 960px wide: top bar, `main#main` (the
 * skip link's target) and footer. Porcelain stays the page colour (body).
 */
export default function JobsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SourceCapture />
      <header className="border-b border-border bg-surface px-4 py-2 min-[760px]:px-8">
        <div className="mx-auto flex max-w-[960px] items-center justify-between gap-3">
          <Link href="/jobs" className="flex min-h-11 items-center gap-2.5 text-base font-semibold text-text no-underline hover:no-underline">
            <ShieldMark />
            Christ Community Church
          </Link>
          <span className="text-[13px] font-semibold text-text-muted">Careers</span>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[960px] flex-1 px-4 py-6 text-base outline-none min-[760px]:px-8 min-[760px]:py-10">
        {children}
      </main>
      <footer className="px-4 py-6 text-center text-[13px] text-text-muted min-[760px]:px-8">Christ Community Church · Careers</footer>
    </div>
  );
}
