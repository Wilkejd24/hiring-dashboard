import { ChurchMark } from "@/components/icons/church-mark";
import { DEAD_LINK_TEXT, NO_SESSION_TEXT } from "./dead-link-text";

/**
 * Review pages' frame (story 3.3, AD-31): no staff header, search or session
 * keep-alive. DESIGN.md app typography, one column, 16px body, 44px touch
 * targets, usable at 375px in Safari.
 */
export function ReviewFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="border-b border-border bg-surface px-4 py-2">
        <div className="mx-auto flex min-h-11 max-w-2xl items-center justify-between gap-3">
          <span className="flex items-center gap-2.5 text-base font-semibold text-text">
            <ChurchMark />
            Christ Community Church
          </span>
          <span className="text-sm font-semibold text-text-muted">Committee review</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 py-6 text-base sm:py-10">{children}</main>
    </>
  );
}

/** A dialog, form or message title (DESIGN.md: h2, Bold 700, 20–22px, sentence case). */
export const reviewTitle = "text-xl font-bold";

/**
 * E03-REQ-22: the one page for unknown, revoked and ended links. No applicant
 * information. `noSession`: the request has no valid review cookie (expired,
 * secret rotated), which says to open the emailed link again.
 */
export function DeadLink({ children, noSession = false }: { children?: React.ReactNode; noSession?: boolean }) {
  return (
    <section className="rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid={noSession ? "no-session" : "dead-link"}>
      <h2 className={reviewTitle}>Link not working</h2>
      <p className="mt-3 text-base">{noSession ? NO_SESSION_TEXT : DEAD_LINK_TEXT}</p>
      {children}
    </section>
  );
}

/** Large primary (DESIGN.md Interactive states), at least 44px tall for touch. */
export const reviewPrimaryButton =
  "inline-flex min-h-11 items-center justify-center rounded-(--radius) bg-accent px-4 py-2 text-base font-semibold text-white no-underline enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-70";
export const reviewSecondaryButton =
  "inline-flex min-h-11 items-center justify-center rounded-(--radius) border border-border-strong bg-surface px-4 py-2 text-[15px] font-semibold text-text no-underline enabled:hover:bg-surface-sunken disabled:cursor-not-allowed disabled:opacity-50";
