import Link from "next/link";

/**
 * The public application pages (AD-E4-8): no staff session, DESIGN.md
 * tokens, sans only, one column, 16px body, 44px touch targets, usable at
 * 360px wide (E04-REQ-14). Every page stays `noindex` (INV-3, story plan).
 */
export default function ApplyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-alabaster bg-white px-4 py-3">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <Link href="/jobs" className="flex min-h-11 items-center text-base font-bold text-charcoal no-underline">
            Christ Community Church
          </Link>
          <span className="text-sm font-semibold text-espresso">Jobs</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 py-6 text-base sm:py-10">{children}</main>
    </>
  );
}
