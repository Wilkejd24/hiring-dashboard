"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "@/components/controls/link";
import { useRouter } from "next/navigation";
import { Check, ExternalLink } from "@/components/icons/icons";
import { button, primaryButton, textButton } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { SETUP_STEPS, stepHref } from "./setup-model";

/** E07-REQ-120, 121: the step list (laptop, 1100px and wider) and "Step n of 5 · name" with a menu (below). Server-rendered links; a click saves nothing. */
export function StepList({ roleId, current, done }: { roleId: string; current: number; done: boolean[] }) {
  const name = SETUP_STEPS[current - 1].name;
  return (
    <nav aria-label="Role setup steps" data-testid="setup-steps">
      <ol className="hidden flex-col gap-1 min-[1100px]:flex" data-testid="step-list">
        {SETUP_STEPS.map((s) => (
          <li key={s.n}>
            <Link
              href={stepHref(roleId, s.n)}
              aria-current={s.n === current ? "step" : undefined}
              className={`flex min-h-11 items-center gap-2.5 rounded-(--radius) border px-3 py-2 text-sm no-underline hover:bg-surface-sunken ${
                s.n === current ? "border-border bg-surface font-semibold text-text shadow-card" : "border-transparent text-text"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold ${
                  done[s.n - 1] ? "border-accent bg-accent text-on-accent" : s.n === current ? "border-brand text-text" : "border-border-strong text-text-muted"
                }`}
              >
                {done[s.n - 1] ? <Check size={12} strokeWidth={3} /> : s.n}
              </span>
              <span>
                {s.name}
                <span className="sr-only">{done[s.n - 1] ? " (done)" : " (not done)"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <details key={current} className="relative min-[1100px]:hidden" data-testid="step-menu">
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-(--radius) border border-border-strong bg-surface px-3 py-2.5 text-sm font-semibold hover:bg-surface-subtle">
          <span data-testid="step-of">
            Step {current} of 5 · {name}
          </span>
          <span aria-hidden="true">▾</span>
        </summary>
        <ol className="absolute inset-x-0 z-10 mt-1 flex flex-col rounded-(--radius-lg) border border-border-strong bg-surface py-1.5 shadow-pop">
          {SETUP_STEPS.map((s) => (
            <li key={s.n}>
              <Link
                href={stepHref(roleId, s.n)}
                aria-current={s.n === current ? "step" : undefined}
                className="flex min-h-11 items-center gap-2 px-3.5 py-2.5 text-sm no-underline hover:bg-surface-subtle"
              >
                <span aria-hidden="true" className="w-5 text-center">
                  {done[s.n - 1] ? <Check size={14} className="mx-auto" /> : s.n}
                </span>
                <span className={s.n === current ? "font-semibold" : undefined}>{s.name}</span>
                <span className="sr-only">{done[s.n - 1] ? " (done)" : " (not done)"}</span>
              </Link>
            </li>
          ))}
        </ol>
      </details>
    </nav>
  );
}

/** A step's save: resolves true when saved or nothing needed saving, false when refused (the step shows why). */
export type StepSaver = () => Promise<boolean>;

/** Link looks with their hover states: the button classes in components/controls/styles.ts hover only `enabled:` buttons, and a link is never enabled. */
const backLink = `${button({ variant: "secondary" })} hover:bg-surface-subtle`;
const continueLink = `${button({ variant: "primary" })} hover:border-accent-hover hover:bg-accent-hover`;

const FrameContext = createContext<{ register: (id: string, saver: StepSaver) => void; unregister: (id: string) => void; submit: () => void } | null>(null);

/** An editor in a step registers how it saves; Save and continue runs every registered saver in order. */
export function useStepSaver(id: string, saver: StepSaver) {
  const frame = useContext(FrameContext);
  const latest = useRef(saver);
  useEffect(() => {
    latest.current = saver;
  });
  useEffect(() => {
    frame?.register(id, () => latest.current());
    return () => frame?.unregister(id);
  }, [frame, id]);
  return frame?.submit ?? (() => {});
}

/**
 * E07-REQ-122, 123, 127: wraps one step's editors and ends them with Back and
 * Save and continue, plus Save and finish later while the role is a Draft.
 * The next step opens only when every save succeeded.
 */
export function StepFrame({
  roleId,
  step,
  draft,
  editable,
  children,
}: {
  roleId: string;
  step: number;
  draft: boolean;
  editable: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const savers = useRef(new Map<string, StepSaver>());
  const [busy, setBusy] = useState(false);
  const last = step === SETUP_STEPS.length;

  async function saveAll(): Promise<boolean> {
    for (const saver of [...savers.current.values()]) {
      if (!(await saver())) return false;
    }
    return true;
  }

  async function run(to: string) {
    if (busy) return;
    setBusy(true);
    try {
      if (await saveAll()) {
        announceSaved("Saved.");
        router.push(to);
      } else {
        // The error sits in the step above this footer: bring it into view for a phone.
        requestAnimationFrame(() => {
          const alert = document.querySelector<HTMLElement>('[data-testid="setup-step"] [role="alert"]');
          alert?.scrollIntoView({ block: "center" });
        });
      }
    } finally {
      setBusy(false);
    }
  }

  const next = stepHref(roleId, step + 1);
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  const ctx = useMemo(
    () => ({
      register: (id: string, saver: StepSaver) => void savers.current.set(id, saver),
      unregister: (id: string) => void savers.current.delete(id),
      submit: () => void runRef.current(next),
    }),
    [next],
  );

  // A new step: move focus to its heading so keyboard and screen-reader users start at the top (not on first load).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    document.querySelector<HTMLElement>('[data-testid="setup-step"] h4')?.focus({ preventScroll: false });
  }, [step]);

  return (
    <FrameContext.Provider value={ctx}>
      {children}
      {last ? (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-divider pt-4" data-testid="step-footer">
          <Link href={stepHref(roleId, step - 1)} className={backLink}>
            Back
          </Link>
        </div>
      ) : (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-divider pt-4" data-testid="step-footer">
          {step > 1 ? (
            <Link href={stepHref(roleId, step - 1)} className={backLink}>
              Back
            </Link>
          ) : null}
          {editable ? (
            <button type="button" className={primaryButton} disabled={busy} onClick={() => void run(next)}>
              {busy ? "Saving…" : "Save and continue"}
            </button>
          ) : (
            <Link href={next} className={continueLink}>
              Continue
            </Link>
          )}
          {editable && draft ? (
            <button type="button" className={textButton} disabled={busy} onClick={() => void run("/roles")}>
              Save and finish later
            </button>
          ) : null}
        </div>
      )}
    </FrameContext.Provider>
  );
}

const DIRTY_EVENT = "setup-form-dirty";

/** E12-REQ-05: a form in the step tells the "Preview listing" link whether it has unsaved changes. */
export function useReportDirty(dirty: boolean) {
  useEffect(() => {
    window.dispatchEvent(new CustomEvent(DIRTY_EVENT, { detail: dirty }));
    return () => {
      window.dispatchEvent(new CustomEvent(DIRTY_EVENT, { detail: false }));
    };
  }, [dirty]);
}

/**
 * E12-REQ-05: "Preview listing", at the top right of the Application and Review
 * and open steps. Opens the staff preview in a new tab. While the Application
 * form has unsaved changes, a muted line says the preview shows the saved ones.
 */
export function PreviewListing({ roleId }: { roleId: string }) {
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const onDirty = (event: Event) => setDirty(Boolean((event as CustomEvent<boolean>).detail));
    window.addEventListener(DIRTY_EVENT, onDirty);
    return () => window.removeEventListener(DIRTY_EVENT, onDirty);
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="preview-listing">
      {dirty ? (
        <span className="text-[13px] text-text-muted" data-testid="preview-saved-note">
          Preview shows your last saved changes.
        </span>
      ) : null}
      <a href={`/roles/${roleId}/preview`} target="_blank" rel="noopener" className={button({ variant: "secondary" })}>
        <ExternalLink size={16} />
        Preview listing<span className="sr-only"> (opens in a new tab)</span>
      </a>
    </div>
  );
}
