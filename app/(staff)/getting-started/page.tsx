import type { Metadata } from "next";
import { ChevronRight, LOGO, Smartphone } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { startOverAction } from "./actions";
import { loadGettingStarted } from "@/components/getting-started/load";
import { Mark, plainButton } from "@/components/getting-started/looks";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Getting started" };

/** One group for the phone and one for each module that has steps. */
const GROUPS = [
  { module: null, title: "Your phone", Icon: Smartphone, fill: "var(--charcoal-ink)", on: "var(--surface)" },
  { module: "receipts", title: "Receipts", Icon: LOGO.receipts, fill: "var(--mod-receipts-fill)", on: "var(--mod-receipts-on)" },
] as const;

/** Story 19.10: every step, in any order and as often as one likes. Always in the menu under one's name. */
export default async function GettingStartedPage() {
  const { steps, progress } = await loadGettingStarted();
  return (
    <section className="mx-auto flex w-full max-w-[680px] flex-col gap-4">
      <div>
        <h1>Getting started</h1>
        <p className="mt-1 text-base text-text-muted">Do them in any order, as often as you like. Practice is never saved or sent.</p>
      </div>
      {GROUPS.map(({ module, title, Icon, fill, on }) => {
        const own = steps.filter((s) => s.module === module);
        if (!own.length) return null;
        const id = `steps-${module ?? "phone"}`;
        return (
          <section key={id} aria-labelledby={id} className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="step-group">
            <div className="flex items-center gap-3 border-b border-divider px-4 py-3">
              <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-(--radius)" style={{ backgroundColor: fill, color: on }}>
                <Icon size={20} />
              </span>
              <h2 id={id} className="min-w-0 flex-1">
                {title}
              </h2>
              <span className="text-sm text-text-muted">
                {own.filter((s) => progress[s.key] === "done").length} of {own.length}
                <span className="sr-only"> done</span>
              </span>
            </div>
            <ol className="m-0 list-none divide-y divide-divider p-0">
              {own.map((s, i) => (
                <li key={s.key}>
                  <Link href={s.href} prefetch={false} className="flex min-h-14 items-center gap-3 px-4 py-2 text-text no-underline hover:bg-surface-subtle hover:no-underline">
                    <Mark n={i + 1} done={progress[s.key] === "done"} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold">{s.title}</span>
                      <span className="block text-sm text-text-muted">{progress[s.key] === "done" ? "Done. Do it again any time." : s.line}</span>
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-text-muted" />
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
      {/* Story 19.19. */}
      {Object.keys(progress).length ? (
        <form action={startOverAction} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-1" data-testid="start-over">
          <p id="start-over-line" className="min-w-0 flex-1 basis-60 text-sm text-text-muted">
            Brings the walkthrough back to Home as if it were your first time. Nothing else changes.
          </p>
          <button type="submit" aria-describedby="start-over-line" className={plainButton}>
            Start over
          </button>
        </form>
      ) : null}
    </section>
  );
}
