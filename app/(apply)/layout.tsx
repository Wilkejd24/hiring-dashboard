/**
 * The public application pages (AD-E4-8): no staff session, DESIGN.md
 * tokens, sans only, 16px body, 44px touch targets, usable at 320px wide
 * (E04-REQ-14). Every page stays `noindex` (INV-3, set in `next.config.ts`).
 *
 * This layout holds only what `/jobs` and `/my` share: the skip link, first in
 * the tab order (E11-REQ-11). Each section's own layout draws its header and
 * the `main#main` the link jumps to, so the header stays outside `main`.
 */
export default function ApplyLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-(--radius) focus:border focus:border-border-strong focus:bg-surface focus:px-4 focus:text-base focus:font-semibold focus:text-text focus:no-underline focus:shadow-pop"
      >
        Skip to main content
      </a>
      {children}
    </>
  );
}
