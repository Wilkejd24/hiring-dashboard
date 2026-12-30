"use client";

// Story 26.4: "Start offboarding" and its dialog, on a person's page and on the module's first page.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startAction, startChoicesAction } from "@/app/(staff)/onboarding/leaving/start-actions";
import { button, inputClass, primaryButton, textButton, type ButtonVariant } from "@/components/controls/styles";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { Dialog } from "@/components/dialogs/dialog";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { StartChoices } from "@/data/access/offboarding-start";
import { firstNameOf } from "@/data/core/first-name";
import { POSSESSION_LABELS, possessionKinds, type PossessionKind } from "@/data/offboarding/possession-kinds";

export function StartOffboarding({ label, personId, variant = "secondary" }: { label: string; personId?: string; variant?: ButtonVariant }) {
  const [choices, setChoices] = useState<StartChoices | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, load] = useTransition();
  const open = () => {
    setError(null);
    load(async () => {
      const result = await startChoicesAction().catch(() => null);
      if (result?.ok) setChoices(result.data);
      else setError(result?.error.message ?? COULD_NOT_SAVE);
    });
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <button type="button" className={`${button({ variant })} min-h-11`} disabled={loading} onClick={open}>
        {loading ? "Opening…" : label}
      </button>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {choices ? <StartDialog choices={choices} personId={personId} onClose={() => setChoices(null)} /> : null}
    </div>
  );
}

const WHEN = [
  { key: "today", label: "It’s today" },
  { key: "later", label: "A later day" },
];

function StartDialog({ choices, personId, onClose }: { choices: StartChoices; personId?: string; onClose: () => void }) {
  const router = useRouter();
  const [who, setWho] = useState(personId ?? "");
  const [when, setWhen] = useState<"today" | "later">("later");
  const [day, setDay] = useState("");
  const [runner, setRunner] = useState(choices.me);
  const [unticked, setUnticked] = useState<Partial<Record<PossessionKind, boolean>>>({});
  const [fields, setFields] = useState<Partial<Record<string, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const dirty = useChanged({ who, when, day, runner, unticked: Object.values(unticked).some(Boolean) ? unticked : null });
  const mayClose = useUnsavedGuard(dirty && !saving, "Discard what you filled in?");
  const person = choices.staff.find((s) => s.id === who);
  const name = person ? firstNameOf(person.name) : null;
  const has = (kind: PossessionKind) => !(unticked[kind] ?? person?.not.includes(kind) ?? false);
  const runners = [{ id: choices.me, name: `${choices.myName} (you)` }, ...choices.staff.filter((s) => s.active && s.id !== who)];

  function submit() {
    setError(null);
    start(async () => {
      const result = await startAction({ personId: who, lastDay: when === "today" ? choices.today : day, runnerId: runner, has: possessionKinds.filter(has) }).catch(() => null);
      if (result?.ok) return router.push(`/onboarding/leaving/${result.data.id}`);
      const wrong = result?.error.fields ?? {};
      setFields(wrong);
      if (!Object.keys(wrong).length) setError(result?.error.message ?? COULD_NOT_SAVE);
    });
  }

  return (
    <Dialog open onClose={() => !saving && onClose()} title="Someone is leaving" testId="start-offboarding">
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) submit();
        }}
      >
        <div>
          <label htmlFor="leaving-who" className="eyebrow block">
            Who
          </label>
          <select
            id="leaving-who"
            className={inputClass}
            value={who}
            onChange={(e) => {
              setWho(e.target.value);
              setUnticked({});
              if (e.target.value === runner) setRunner(choices.me);
              setFields({});
            }}
          >
            <option value="">Choose a staff member</option>
            {choices.staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <FieldError id="leaving-who-error" message={fields.personId} />
        </div>
        <div className="flex flex-col items-start gap-2">
          <span className="eyebrow">Last day</span>
          <SegmentedControl label="Last day" segments={[...WHEN]} selected={when} onSelect={(key) => setWhen(key as "today" | "later")} block />
          {when === "later" ? <input type="date" aria-label="Last day, the date" className={inputClass} value={day} min={choices.today} onChange={(e) => setDay(e.target.value)} /> : null}
          <FieldError id="leaving-day-error" message={fields.lastDay} />
        </div>
        <div>
          <label htmlFor="leaving-runner" className="eyebrow block">
            Who runs it
          </label>
          <select id="leaving-runner" className={inputClass} value={runner} onChange={(e) => setRunner(e.target.value)}>
            {runners.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <FieldError id="leaving-runner-error" message={fields.runnerId} />
        </div>
        {person ? (
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="eyebrow p-0">What do they have?</legend>
            <p className="m-0 text-sm text-text-muted">
              {person.onRecord ? `Ticked from ${name}’s record. ` : `Nothing is on record for ${name} yet, so everything is ticked. `}
              Untick what they never had. Not sure? Leave it.
            </p>
            <div className="grid grid-cols-2 gap-x-4">
              {possessionKinds.map((kind) => (
                <label key={kind} className="flex min-h-9 items-center gap-2 text-sm max-[759px]:min-h-11">
                  <input type="checkbox" className="size-4 shrink-0" checked={has(kind)} onChange={(e) => setUnticked((u) => ({ ...u, [kind]: !e.target.checked }))} />
                  {POSSESSION_LABELS[kind]}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        <p className="m-0 rounded-(--radius) bg-surface-subtle p-3 text-sm text-text-muted">Only Portal admins and whoever runs it will see this. Nobody is told, and no email goes out.</p>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={() => mayClose() && onClose()}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving}>
            {saving ? "Starting…" : "Start offboarding"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
