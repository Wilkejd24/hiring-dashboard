import Link from "@/components/controls/link";
import { ChurchMark } from "@/components/icons/church-mark";

/**
 * `/my` (the applicant's own page): the header and one 672px column the apply
 * pages had before story 11.2, unchanged. Every page stays `noindex` (INV-3).
 */
export default function MyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-border bg-surface px-4 py-2">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <Link href="/jobs" className="flex min-h-11 items-center gap-2.5 text-base font-semibold text-text no-underline hover:no-underline">
            <ChurchMark />
            Christ Community Church
          </Link>
          <span className="text-sm font-semibold text-text-muted">Jobs</span>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-2xl px-4 py-6 text-base sm:py-10">{children}</main>
    </>
  );
}
