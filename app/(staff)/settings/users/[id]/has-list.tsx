"use client";

// "What Robin has", open: one line for each thing we give, and the dialog that changes it.

import { useState } from "react";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { Dialog } from "@/components/dialogs/dialog";
import { formatChurchDate } from "@/components/formatting/format";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { useSave } from "@/components/forms/use-save";
import { Check } from "@/components/icons/icons";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import type { PossessionLine } from "@/data/access/possessions";
import { NOTE_MAX, OTHER, POSSESSION_LABELS, possessionKinds, type PossessionKind } from "@/data/offboarding/possession-kinds";
import { savePossessionAction } from "./possession-actions";

type State = "has" | "no" | "unknown";
type Editing = { kind: PossessionKind | typeof OTHER; id: string | null; title: string; label: string; state: State; note: string; givenOn: string };

const STATES: { key: State; label: string }[] = [
  { key: "has", label: "They have it" },
  { key: "no", label: "They don’t" },
  { key: "unknown", label: "Not on record" },
];

function Row({ state, title, line, onChange }: { state: State; title: string; line: string; onChange?: () => void }) {
  const circle = state === "has" ? "border-sage bg-sage text-white" : state === "no" ? "border-dashed border-border-strong" : "border-border-strong";
  return (
    <li className="flex items-center gap-3 py-2.5" data-testid="possession" data-state={state}>
      <span className={`flex size-6 shrink-0 items-center justify-center rounded-full border-2 ${circle}`} aria-hidden>
        {state === "has" ? <Check size={14} /> : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-text-muted">{line}</span>
      </span>
      {onChange ? (
        <button type="button" className={textButton} aria-label={`Change ${title}`} onClick={onChange}>
          Change
        </button>
      ) : null}
    </li>
  );
}

function lineFor(saved: PossessionLine | undefined): string {
  if (!saved) return "Not on record";
  if (!saved.has) return "They don’t have one";
  return [saved.note, saved.givenOn ? formatChurchDate(saved.givenOn) : null].filter(Boolean).join(" · ") || "They have it";
}

export function HasList({ personId, lines, portalAccess }: { personId: string; lines: PossessionLine[]; portalAccess: boolean }) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const { save, pending, error, fixed, clear } = useSave();
  const [opened, setOpened] = useState<Editing | null>(null);
  const changed = useChanged(editing, opened);
  const mayClose = useUnsavedGuard(editing !== null && changed && !pending, "Discard your changes?");
  const open = (e: Editing) => (clear(), setOpened(e), setEditing(e));
  const edit = (patch: Partial<Editing>) => (fixed(...Object.keys(patch)), setEditing((was) => was && { ...was, ...patch }));

  const rowFor = (kind: PossessionKind | typeof OTHER, title: string, saved: PossessionLine | undefined) => {
    const state: State = saved ? (saved.has ? "has" : "no") : "unknown";
    const values = { kind, id: kind === OTHER ? (saved?.id ?? null) : null, title, label: saved?.label ?? "", state, note: saved?.note ?? "", givenOn: saved?.givenOn ?? "" };
    return <Row key={saved?.id ?? kind} state={state} title={title} line={lineFor(saved)} onChange={() => open(values)} />;
  };
  const fixedRows = possessionKinds.map((kind) => rowFor(kind, POSSESSION_LABELS[kind], lines.find((l) => l.kind === kind)));
  // The staff portal is read from their access, never ticked. It sits with the email.
  const afterEmail = possessionKinds.indexOf("email") + 1;
  fixedRows.splice(afterEmail, 0, <Row key="portal" state={portalAccess ? "has" : "no"} title="Staff portal" line={portalAccess ? "Access is on · ticks itself" : "Access is off"} />);

  const adding = editing?.kind === OTHER && editing.id === null;
  function submit() {
    if (!editing) return;
    const { kind, id, label, state, note, givenOn } = editing;
    save(
      () => savePossessionAction(personId, { kind, id, label, state, note, givenOn }),
      "Saved",
      () => setEditing(null),
    );
  }

  return (
    <>
      <ul className="m-0 flex list-none flex-col divide-y divide-divider p-0">
        {fixedRows}
        {lines.filter((l) => l.kind === OTHER).map((l) => rowFor(OTHER, l.label!, l))}
      </ul>
      <button type="button" className={`${secondaryButton} self-start`} onClick={() => open({ kind: OTHER, id: null, title: "", label: "", state: "has", note: "", givenOn: "" })}>
        Add something else
      </button>
      <p className="text-sm text-text-muted">Never write a password here.</p>

      <Dialog open={editing !== null} onClose={() => !pending && setEditing(null)} title={adding ? "Add something else" : (editing?.title ?? "")}>
        {editing ? (
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!pending) submit();
            }}
          >
            {adding ? null : <SegmentedControl label={editing.title} segments={STATES} selected={editing.state} onSelect={(key) => edit({ state: key as State })} block />}
            {editing.kind === OTHER && !adding && editing.state !== "has" ? <p className="text-sm text-text-muted">Saving takes this line off the list.</p> : null}
            {editing.state === "has" ? (
              <>
                {editing.kind === OTHER ? (
                  <label className="flex flex-col gap-1">
                    <span className="eyebrow">What it is</span>
                    <input className={inputClass} value={editing.label} maxLength={NOTE_MAX} aria-invalid={error?.fields.label ? true : undefined} aria-describedby={error?.fields.label ? "possession-label-error" : undefined} onChange={(e) => edit({ label: e.target.value })} />
                    <FieldError id="possession-label-error" message={error?.fields.label} />
                  </label>
                ) : null}
                <label className="flex flex-col gap-1">
                  <span className="eyebrow">Note (optional)</span>
                  <input className={inputClass} value={editing.note} maxLength={NOTE_MAX} aria-invalid={error?.fields.note ? true : undefined} aria-describedby={error?.fields.note ? "possession-note-error" : undefined} onChange={(e) => edit({ note: e.target.value })} />
                  <FieldError id="possession-note-error" message={error?.fields.note} />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="eyebrow">Day given (optional)</span>
                  <input type="date" className={inputClass} value={editing.givenOn} aria-invalid={error?.fields.givenOn ? true : undefined} aria-describedby={error?.fields.givenOn ? "possession-day-error" : undefined} onChange={(e) => edit({ givenOn: e.target.value })} />
                  <FieldError id="possession-day-error" message={error?.fields.givenOn} />
                </label>
                <p className="text-sm text-text-muted">Never write a password here.</p>
              </>
            ) : null}
            {error ? <ErrorBox>{error.message}</ErrorBox> : null}
            <div className="flex justify-end gap-2">
              <button type="button" className={textButton} disabled={pending} onClick={() => mayClose() && setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className={primaryButton} disabled={pending}>
                {pending ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        ) : null}
      </Dialog>
    </>
  );
}
