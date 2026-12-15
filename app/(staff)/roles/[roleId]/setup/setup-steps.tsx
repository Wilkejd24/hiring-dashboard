"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { announceSaved, primaryButton, textButton } from "../../ui";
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
              className={`flex min-h-11 items-center gap-2.5 rounded-md border px-3 py-2 text-base no-underline hover:bg-alabaster ${
                s.n === current ? "border-charcoal bg-porcelain font-semibold" : "border-transparent"
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-sm font-semibold ${
                  done[s.n - 1] ? "border-charcoal bg-charcoal text-white" : "border-[#cfc4ad] text-[#6d6a66]"
                }`}
              >
                {done[s.n - 1] ? "✓" : s.n}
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
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-md border border-[#cfc4ad] bg-white px-3 py-2.5 text-base font-semibold">
          <span data-testid="step-of">
            Step {current} of 5 · {name}
          </span>
          <span aria-hidden="true">▾</span>
        </summary>
        <ol className="absolute inset-x-0 z-10 mt-1 flex flex-col rounded-lg border border-[#cfc4ad] bg-white py-1.5 shadow-[0_8px_24px_rgba(48,47,46,0.15)]">
          {SETUP_STEPS.map((s) => (
            <li key={s.n}>
              <Link
                href={stepHref(roleId, s.n)}
                aria-current={s.n === current ? "step" : undefined}
                className="flex min-h-11 items-center gap-2 px-3.5 py-2.5 text-base no-underline hover:bg-porcelain"
              >
                <span aria-hidden="true" className="w-5 text-center">
                  {done[s.n - 1] ? "✓" : s.n}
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

/** Link looks with their hover states: ui.tsx's button classes hover only `enabled:` buttons, and a link is never enabled. */
const backLink =
  "inline-flex min-h-11 items-center rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal no-underline hover:bg-alabaster";
const continueLink =
  "inline-flex min-h-11 items-center rounded-md border border-terracotta bg-terracotta px-4 py-2 text-sm font-bold text-white no-underline hover:border-terracotta-hover hover:bg-terracotta-hover";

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
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-alabaster pt-4" data-testid="step-footer">
          <Link href={stepHref(roleId, step - 1)} className={backLink}>
            Back
          </Link>
        </div>
      ) : (
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-alabaster pt-4" data-testid="step-footer">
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
