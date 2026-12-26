"use client";

import { useState, useTransition } from "react";
import { nothingToRead, NOTE_MAX } from "@/data/hiring/hire-page-model";
import type { OnboardingView } from "@/data/hiring/onboarding-view";
import { formatDay } from "@/components/formatting/format";
import { saveWelcomeDetailsAction, sendWelcomeAction, type WelcomeForm } from "../../roles/onboarding-actions";
import type { FormState } from "../../../../data/access/hiring-action-guard";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

const MAX_ITEMS = 10;

function clock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

type Errors = { message: string; fields: Record<string, string> } | null;

function useCall(done: string, onDone: () => void) {
  const [error, setError] = useState<Errors>(null);
  const [pending, start] = useTransition();
  const run = (call: () => Promise<FormState>) => {
    setError(null);
    start(async () => {
      let result: FormState;
      try {
        result = await call();
      } catch {
        setError({ message: COULD_NOT_SAVE, fields: {} });
        return;
      }
      if (result?.ok) {
        announceSaved(done);
        onDone();
      } else if (result) setError({ message: result.error.message, fields: result.error.fields ?? {} });
    });
  };
  return { error, pending, run, fields: error?.fields ?? {} };
}

/** E08-REQ-33: the welcome details form. */
function DetailsDialog({ open, onClose, applicationId, firstName, welcome, staff }: { open: boolean; onClose: () => void; applicationId: string; firstName: string; welcome: OnboardingView["welcome"]; staff: { id: string; name: string }[] }) {
  // Someone who is no longer active is dropped, so saving doesn't send a stale id.
  const active = (id: string | null) => (id && staff.some((u) => u.id === id) ? id : "");
  const [form, setForm] = useState<WelcomeForm>({
    arrivalTime: welcome.arrivalTime ?? "",
    place: welcome.place ?? "",
    contactUserId: active(welcome.contactUserId),
    note: welcome.note ?? "",
    noteFromUserId: active(welcome.noteFromUserId),
    buddyUserId: active(welcome.buddyUserId),
    supervisorUserId: active(welcome.supervisorUserId),
    bring: welcome.bring ?? "",
    schedule: welcome.schedule,
  });
  const { error, pending, run, fields } = useCall("Welcome details saved", onClose);
  useUnsavedGuard(useChanged(form) && open && !pending, "Discard your changes to the welcome?");
  const set = (patch: Partial<WelcomeForm>) => setForm((f) => ({ ...f, ...patch }));
  const picker = (id: string, label: string, key: "contactUserId" | "buddyUserId" | "supervisorUserId" | "noteFromUserId") => (
    <>
      <label htmlFor={id} className="mt-3 mb-1 block text-sm font-semibold">
        {label}
      </label>
      <select id={id} className={inputClass} value={form[key]} disabled={pending} onChange={(e) => set({ [key]: e.target.value })} aria-invalid={fields[key] ? true : undefined}>
        <option value="">No one</option>
        {staff.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
      <FieldError id={`${id}-error`} message={fields[key]} />
    </>
  );
  const setItem = (i: number, patch: Partial<{ time: string; title: string }>) => set({ schedule: form.schedule.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title="Welcome details" testId="welcome-dialog">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveWelcomeDetailsAction(applicationId, form));
        }}
      >
        <p className="mb-2 text-sm text-text-muted">What the new hire sees on their welcome page. Everything here is optional.</p>
        <label htmlFor="welcome-arrival" className="mb-1 block text-sm font-semibold">
          Arrival time
        </label>
        <input id="welcome-arrival" type="time" className={`${inputClass} min-h-11 sm:w-44`} value={form.arrivalTime} disabled={pending} onChange={(e) => set({ arrivalTime: e.target.value })} aria-invalid={fields.arrivalTime ? true : undefined} />
        <FieldError id="welcome-arrival-error" message={fields.arrivalTime} />
        <label htmlFor="welcome-place" className="mt-3 mb-1 block text-sm font-semibold">
          Place
        </label>
        <input id="welcome-place" className={inputClass} value={form.place} maxLength={300} disabled={pending} onChange={(e) => set({ place: e.target.value })} aria-invalid={fields.place ? true : undefined} />
        <FieldError id="welcome-place-error" message={fields.place} />
        {picker("welcome-contact", "Who to ask for", "contactUserId")}
        {picker("welcome-buddy", "Buddy", "buddyUserId")}
        {picker("welcome-supervisor", "Supervisor", "supervisorUserId")}
        <label htmlFor="welcome-note" className="mt-3 mb-1 block text-sm font-semibold">
          A note for them
        </label>
        <textarea id="welcome-note" rows={4} maxLength={NOTE_MAX} className={inputClass} value={form.note} disabled={pending} onChange={(e) => set({ note: e.target.value })} aria-invalid={fields.note ? true : undefined} aria-describedby="welcome-note-hint welcome-note-error" />
        <p id="welcome-note-hint" className="mt-1 text-sm text-text-muted">
          Up to {NOTE_MAX} characters. {firstName} reads this at the top of their page.
        </p>
        <FieldError id="welcome-note-error" message={fields.note} />
        {picker("welcome-note-from", "The note is from", "noteFromUserId")}
        <label htmlFor="welcome-bring" className="mt-3 mb-1 block text-sm font-semibold">
          What to bring
        </label>
        <textarea id="welcome-bring" rows={3} className={inputClass} value={form.bring} disabled={pending} onChange={(e) => set({ bring: e.target.value })} aria-invalid={fields.bring ? true : undefined} />
        <FieldError id="welcome-bring-error" message={fields.bring} />
        <fieldset className="mt-3">
          <legend className="mb-1 text-sm font-semibold">First-day schedule</legend>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {form.schedule.map((item, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2" data-testid="welcome-schedule-row">
                <input type="time" aria-label={`Time ${i + 1}`} className={`${inputClass} min-h-11 w-36!`} value={item.time} disabled={pending} onChange={(e) => setItem(i, { time: e.target.value })} />
                <input aria-label={`What happens ${i + 1}`} className={`${inputClass} min-h-11 min-w-0 flex-1`} value={item.title} maxLength={120} disabled={pending} onChange={(e) => setItem(i, { title: e.target.value })} />
                <button type="button" className={`${textButton} min-h-11`} disabled={pending} onClick={() => set({ schedule: form.schedule.filter((_, j) => j !== i) })}>
                  Remove<span className="sr-only"> item {i + 1}</span>
                </button>
              </li>
            ))}
          </ul>
          {form.schedule.length < MAX_ITEMS ? (
            <button type="button" className={`${secondaryButton} mt-2 min-h-11`} disabled={pending} onClick={() => set({ schedule: [...form.schedule, { time: "", title: "" }] })}>
              Add an item
            </button>
          ) : (
            <p className="mt-1 text-sm text-text-muted">Up to {MAX_ITEMS} items.</p>
          )}
          <FieldError id="welcome-schedule-error" message={fields.schedule ?? Object.entries(fields).find(([k]) => k.startsWith("schedule"))?.[1]} />
        </fieldset>
        {error && Object.keys(fields).length === 0 ? (
          <div className="mt-3">
            <ErrorBox>{error.message}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} disabled={pending} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** An open read-and-sign task the new hire can't tick yet: no file and no written instructions. */
export const hasNothingToRead = (t: OnboardingView["tasks"][number]): boolean =>
  t.assigneeKind === "new_hire" && t.state === "open" && nothingToRead({ kind: t.hireTaskKind, hasFile: t.file !== null, details: t.details });

/** What the hire's page would be missing if the welcome went now. A warning only: sending is never blocked. */
export function pageWarning(view: OnboardingView, firstName: string): string | null {
  if (view.status === "not_started") return `Onboarding hasn't been started, so ${firstName}'s page will show no tasks.`;
  const empty = view.tasks.filter(hasNothingToRead);
  if (empty.length === 0) return null;
  const names = new Intl.ListFormat("en-US").format(empty.map((t) => `“${t.title}”`));
  return `${names} ${empty.length === 1 ? "has" : "have"} nothing to read yet, so ${firstName} can't tick ${empty.length === 1 ? "it" : "them"}. Add a file or instructions first.`;
}

export function SendDialog({ open, onClose, applicationId, firstName, again, warning }: { open: boolean; onClose: () => void; applicationId: string; firstName: string; again: boolean; warning: string | null }) {
  const { error, pending, run } = useCall("Welcome sent", onClose);
  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title={again ? "Send the welcome again?" : "Send the welcome?"} testId="welcome-send-dialog">
      <p className="text-base">
        {firstName} gets an email from the Welcome template with a private link to their welcome page.
        {again ? " Sending again makes a new link; the old one stops working once the new one is opened." : ""} You can change the email in Settings → Templates.
      </p>
      {warning ? (
        <div role="status" className="mt-3 break-words rounded-(--radius) border border-border bg-warning-bg px-3 py-2 text-sm text-warning-text" data-testid="welcome-send-warning">
          {warning}
        </div>
      ) : null}
      {error ? (
        <div className="mt-3">
          <ErrorBox>{error.message}</ErrorBox>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={textButton} disabled={pending} onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={primaryButton} disabled={pending} onClick={() => run(() => sendWelcomeAction(applicationId))} data-testid="welcome-send-confirm">
          {pending ? "Sending…" : "Send welcome"}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * Story 8.5 (E08-REQ-33, 34): the welcome details (arrival, place, contact, what to bring, first-day schedule) and
 * Send again, on the person page (story 20.2), for a user with `onboarding.manage`. The first send and "See their
 * page" are buttons in that page's head.
 */
export function WelcomeEditor({ view, applicationId, firstName }: { view: OnboardingView; applicationId: string; firstName: string }) {
  const [dialog, setDialog] = useState<"details" | "send" | null>(null);
  const w = view.welcome;
  const filled = Boolean(w.arrivalTime || w.place || w.contactName || w.bring || w.schedule.length > 0 || w.note || w.buddyName || w.supervisorName);
  return (
    <div data-testid="welcome-editor">
      <p className="m-0 text-sm text-text-muted" data-testid="welcome-summary">
        {filled
          ? [w.arrivalTime ? `Arrive ${clock(w.arrivalTime)}` : null, w.place, w.contactName ? `Ask for ${w.contactName}` : null, w.buddyName ? `Buddy ${w.buddyName}` : null, w.supervisorName ? `Supervisor ${w.supervisorName}` : null, w.note ? `Note from ${w.noteFromName ?? "someone"}` : null, w.schedule.length ? `${w.schedule.length} schedule ${w.schedule.length === 1 ? "item" : "items"}` : null]
              .filter(Boolean)
              .join(" · ")
          : "No welcome details yet."}
      </p>
      <p className="mt-1 text-sm text-text-muted" data-testid="welcome-sent">
        {w.sentAt ? `Sent ${formatDay(w.sentAt)}.` : "Not sent yet."}
        {!view.hasEmail ? " Add an email address to send it." : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={`${secondaryButton} min-h-11`} onClick={() => setDialog("details")} data-testid="welcome-edit">
          Welcome details…
        </button>
        {w.sentAt ? (
          <button type="button" className={`${secondaryButton} min-h-11`} disabled={!view.hasEmail} onClick={() => setDialog("send")} data-testid="welcome-send">
            Send again…
          </button>
        ) : null}
      </div>
      {dialog === "details" ? <DetailsDialog open onClose={() => setDialog(null)} applicationId={applicationId} firstName={firstName} welcome={w} staff={view.contacts} /> : null}
      {dialog === "send" ? <SendDialog open onClose={() => setDialog(null)} applicationId={applicationId} firstName={firstName} again={w.sentAt !== null} warning={pageWarning(view, firstName)} /> : null}
    </div>
  );
}
