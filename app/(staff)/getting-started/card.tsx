import { Car, Check, ChevronRight, Receipt, Smartphone, Upload } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import type { Progress } from "@/data/core/getting-started-model";
import { allSetReadAction, hideCardAction } from "./actions";
import { darkButton, Mark, plainButton, quietButton } from "@/components/getting-started/looks";
import { cardFor, type Step } from "@/components/getting-started/steps";

const STEP_ICON = { phone: Smartphone, receipt: Receipt, trip: Car, "hand-in": Upload } as const;
const card = "rounded-(--radius-lg) border border-border bg-surface shadow-card";

/**
 * Story 19.10: "Getting started" on Home. The next step and how far along; on a laptop every step beside it. Gone once
 * it is hidden, or once "You're all set" is read; the steps stay in the menu under one's name.
 */
export function GettingStartedCard({ steps, progress, guides }: { steps: Step[]; progress: Progress; guides: boolean }) {
  const shown = cardFor(steps, progress);
  if (!shown) return null;
  if (shown === "all-set") {
    return (
      <section aria-labelledby="getting-started-title" className={`${card} flex flex-wrap items-center gap-4 p-5`} data-testid="getting-started">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-success-bg text-success-text">
          <Check size={20} />
        </span>
        <div className="min-w-0 flex-1 basis-60">
          <h2 id="getting-started-title">You’re all set</h2>
          <p className="text-sm text-text-muted">{guides ? "Guides and files are further down this page. " : ""}To go through a step again, open Getting started under your name.</p>
        </div>
        <form action={allSetReadAction} className="max-[759px]:w-full">
          <button type="submit" className={`${plainButton} max-[759px]:w-full`}>
            OK
          </button>
        </form>
      </section>
    );
  }
  const { next } = shown;
  const done = steps.filter((s) => progress[s.key] === "done").length;
  const Icon = STEP_ICON[next.key];
  const several = steps.length > 1;
  return (
    <section aria-labelledby="getting-started-title" className={`${card} ${several ? "min-[1000px]:grid min-[1000px]:grid-cols-[1fr_1.15fr]" : ""}`} data-testid="getting-started">
      <div className={`flex flex-col gap-3 p-5 ${several ? "" : "min-[760px]:max-w-[520px]"}`}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="getting-started-title">Getting started</h2>
          <form action={hideCardAction}>
            <button type="submit" className={`${quietButton} -mr-3`}>
              Hide<span className="sr-only"> Getting started</span>
            </button>
          </form>
        </div>
        {several ? (
          <div aria-hidden="true" className="flex gap-1">
            {steps.map((s) => (
              <span key={s.key} className={`h-1.5 flex-1 rounded-full ${progress[s.key] === "done" ? "bg-success-text" : "bg-surface-sunken"}`} />
            ))}
          </div>
        ) : null}
        <p className="text-sm text-text-muted" data-testid="getting-started-count">
          {done ? `${done} of ${steps.length} done. ` : several ? `${steps.length} short steps. ` : "One short step. "}Stop any time.
        </p>
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-(--radius) bg-surface-sunken text-text">
            <Icon size={20} />
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold">{next.title}</p>
            <p className="text-sm text-text-muted">{next.line}</p>
          </div>
        </div>
        <Link href={next.href} className={`${darkButton} min-h-12 w-full`} prefetch={false} aria-label={`Start: ${next.title}`}>
          Start
        </Link>
        {several ? (
          <Link href="/getting-started" className="-mb-2 flex min-h-11 items-center justify-between text-sm font-semibold text-text no-underline hover:underline min-[1000px]:hidden">
            See all {steps.length} steps
            <ChevronRight size={16} />
          </Link>
        ) : null}
      </div>
      {several ? (
        <ol className="m-0 list-none self-center divide-y divide-divider border-l border-divider px-6 py-3 max-[999px]:hidden" data-testid="getting-started-steps">
          {steps.map((s, i) => (
            <li key={s.key}>
              <Link href={s.href} prefetch={false} aria-current={s.key === next.key ? "step" : undefined} className={`flex min-h-12 items-center gap-3 text-sm text-text no-underline hover:underline ${s.key === next.key ? "font-semibold" : ""}`}>
                <Mark n={i + 1} done={progress[s.key] === "done"} now={s.key === next.key} />
                {s.title}
              </Link>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
