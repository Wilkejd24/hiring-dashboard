"use client";

// Story 26.9: what "Start onboarding" asks about a hire, and how many steps that makes.

import { SegmentedControl } from "@/components/controls/segmented-control";
import { BACKGROUND_CHECK_TITLE, NEED_LABELS, needs, planSteps, type FitAnswers, type FitTask } from "@/data/hiring/onboarding-fits";

const EMPLOYMENT = [
  { key: "employee", label: "An employee" },
  { key: "contractor", label: "A contractor" },
];

function Box({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm max-[759px]:min-h-11">
      <input type="checkbox" className="size-4 shrink-0" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function FitQuestions({ firstName, answers, disabled, onChange }: { firstName: string; answers: FitAnswers; disabled: boolean; onChange: (answers: FitAnswers) => void }) {
  const set = (patch: Partial<FitAnswers>) => onChange({ ...answers, ...patch });
  return (
    <div className="mt-4 flex flex-col gap-3">
      <div className="flex flex-col items-start gap-1">
        <span className="text-sm font-semibold">{firstName} is</span>
        <SegmentedControl label={`${firstName} is`} segments={[...EMPLOYMENT]} selected={answers.employment} onSelect={(key) => set({ employment: key as FitAnswers["employment"] })} />
        <div className="flex flex-wrap gap-x-5">
          <Box label="Full time" checked={answers.fullTime} disabled={disabled} onChange={(fullTime) => set({ fullTime })} />
          <Box label="A pastor" checked={answers.pastor} disabled={disabled} onChange={(pastor) => set({ pastor })} />
        </div>
      </div>
      <fieldset className="m-0 border-0 p-0">
        <legend className="p-0 text-sm font-semibold">The job needs</legend>
        <div className="grid grid-cols-2 gap-x-4">
          {needs.map((need) => (
            <Box key={need} label={NEED_LABELS[need]} checked={answers.needs.includes(need)} disabled={disabled} onChange={(on) => set({ needs: on ? [...answers.needs, need] : answers.needs.filter((n) => n !== need) })} />
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export function FitCount({ firstName, steps, answers, worksWithMinors }: { firstName: string; steps: FitTask[]; answers: FitAnswers; worksWithMinors: boolean }) {
  const { kept, leftOut, addCheck } = planSteps(steps, answers, worksWithMinors);
  const count = kept.length + (addCheck ? 1 : 0);
  return (
    <p className="m-0 mt-3 rounded-(--radius) bg-surface-subtle p-3 text-sm" data-testid="fit-count" role="status">
      <b>
        {count} {count === 1 ? "step" : "steps"} for {firstName}.
      </b>{" "}
      {leftOut.length > 0 ? `Left out: ${leftOut.map((t) => t.title).join("; ")}.` : "Nothing is left out."}
      {addCheck ? ` Includes “${BACKGROUND_CHECK_TITLE}”, added for a role that works with minors.` : ""}
    </p>
  );
}
