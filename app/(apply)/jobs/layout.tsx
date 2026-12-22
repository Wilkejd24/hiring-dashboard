import type { Metadata } from "next";
import { churchSans, churchSerif } from "./fonts";
import { SiteHeader } from "./site-header";
import { SourceCapture } from "./source-capture";
import "./church.css";

// INV-3 (narrowed, E12-REQ-10): the root layout says noindex; the careers pages are the ones search engines may index.
// A job that is not listed overrides this in its not-found.tsx; the application page (`/jobs/<id>/apply`, story 15.1) sets noindex itself.
export const metadata: Metadata = { robots: { index: true, follow: true } };

/**
 * E11-REQ-11: the careers pages' frame, in the church website's look: banner,
 * `main#main` (the skip link's target) and a one-line footer. A role's pages are 960px
 * wide; the list's sections are wider.
 */
export default function JobsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`church flex min-h-dvh flex-col ${churchSans.variable} ${churchSerif.variable}`}>
      <SourceCapture />
      <SiteHeader />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[960px] flex-1 px-4 py-6 text-base outline-none has-[[data-careers]]:max-w-[1264px] has-[[data-careers]]:px-3 min-[760px]:px-8 min-[760px]:py-10 min-[760px]:has-[[data-careers]]:px-6"
      >
        {children}
      </main>
      <footer className="px-4 py-6 text-center text-[13px] text-text-muted min-[760px]:px-8">Christ Community Church · Careers</footer>
    </div>
  );
}
