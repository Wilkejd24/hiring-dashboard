"use client";

import { PhoneInput } from "@/app/ui/contact-inputs";
import { formatPhone } from "@/src/core/phone-format";
import Link from "@/app/ui/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { DOCUMENT_ACCEPT, DOCUMENT_HINT } from "@/src/core/document-types";
import type { NewHireDetails } from "@/src/hiring/new-hire-details-seal";

/**
 * E08-REQ-40..45, 39: the new hire's task forms, phone first (one column, 16px text so iOS doesn't zoom, 44px
 * touch targets). Typed details are never kept on the device and never logged; a refusal keeps what was typed.
 */

type Answer = { ok: true } | { ok: false; error: { code: string; message: string; fields?: Record<string, string> } };

const inputClass = "block min-h-11 w-full rounded-(--radius) border border-border bg-surface px-3 py-2 text-base text-text placeholder:text-text-muted hover:border-border-strong focus:border-brand aria-[invalid=true]:border-danger-solid";
const submitClass =
  "min-h-11 w-full rounded-(--radius) border border-accent bg-accent px-4 text-base font-semibold text-white enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto";

function usePost(taskId: string) {
  const router = useRouter();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  async function send(init: RequestInit, failed: string) {
    setPending(true);
    setError(null);
    setFields({});
    setSaved(false);
    try {
      const response = await fetch(`/my/welcome-tasks/${taskId}/submit`, { method: "POST", ...init });
      const answer = (await response.json().catch(() => null)) as Answer | null;
      if (answer?.ok) {
        setSaved(true);
        router.refresh();
      } else if (answer && !answer.ok) {
        setFields(answer.error.fields ?? {});
        setError(answer.error.fields && Object.keys(answer.error.fields).length > 0 ? null : answer.error.message);
        if (response.status === 409 || response.status === 404) router.refresh();
      } else setError(failed);
    } catch {
      setError(failed);
    } finally {
      setPending(false);
    }
  }
  return { fields, error, pending, saved, send };
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} role="alert" className="mt-1 border-l-4 border-danger-solid pl-2 text-sm font-semibold text-text">
      {message}
    </p>
  ) : null;
}

function FormError({ message }: { message: string | null }) {
  return message ? (
    <div role="alert" className="rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg px-3 py-2.5 text-sm" data-testid="task-error">
      {message}
    </div>
  ) : null;
}

function Done({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-(--radius-lg) border border-border bg-surface p-4" role="status" data-testid="task-done">
      {children}
    </div>
  );
}

export function BackLink() {
  return (
    <Link href="/my" className="inline-flex min-h-11 items-center font-bold text-text underline" data-testid="task-back">
      Back to your welcome page
    </Link>
  );
}

export function AcknowledgeForm({ taskId, hasFile, done }: { taskId: string; hasFile: boolean; done: boolean }) {
  const { fields, error, pending, saved, send } = usePost(taskId);
  const [confirm, setConfirm] = useState(false);
  if (done || saved) return <Done>You&apos;ve read this. Thank you.</Done>;
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!pending) void send({ headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "acknowledge", confirm }) }, "We couldn't save this. Try again.");
  }
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4" data-testid="acknowledge-form">
      {hasFile ? (
        <a href={`/my/welcome-tasks/${taskId}/file`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center font-bold text-text underline" data-testid="task-file-link">
          Open the document
        </a>
      ) : null}
      <label className="flex min-h-11 items-start gap-3">
        <input type="checkbox" className="mt-1 size-6 shrink-0" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} aria-describedby="confirm-error" data-testid="acknowledge-check" />
        <span>I have read this</span>
      </label>
      <FieldError id="confirm-error" message={fields.confirm} />
      <FormError message={error} />
      <button type="submit" className={submitClass} disabled={pending} data-testid="acknowledge-submit">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

export function TickForm({ taskId, done }: { taskId: string; done: boolean }) {
  const { error, pending, saved, send } = usePost(taskId);
  if (done || saved) return <Done>Marked done. Thank you.</Done>;
  return (
    <div className="flex flex-col gap-4">
      <FormError message={error} />
      <button
        type="button"
        className={submitClass}
        disabled={pending}
        onClick={() => void send({ headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "tick" }) }, "We couldn't save this. Try again.")}
        data-testid="tick-submit"
      >
        {pending ? "Saving…" : "Mark as done"}
      </button>
    </div>
  );
}

export function UploadForm({ taskId, done, fileName }: { taskId: string; done: boolean; fileName: string | null }) {
  const { fields, error, pending, saved, send } = usePost(taskId);
  const [clientError, setClientError] = useState<string | null>(null);
  if (done || saved) return <Done>{fileName ? `Your file ${fileName} is saved.` : "Your file is saved."} Thank you.</Done>;
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const file = (event.currentTarget.elements.namedItem("file") as HTMLInputElement | null)?.files?.[0];
    if (!file) {
      setClientError("Choose a file.");
      return;
    }
    setClientError(null);
    const form = new FormData();
    form.set("file", file);
    void send({ body: form }, "We couldn't save your file. Try again.");
  }
  const message = clientError ?? fields.file;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4" data-testid="upload-form">
      <div>
        <label htmlFor="file" className="font-bold">
          Choose a file
        </label>
        <input id="file" name="file" type="file" accept={DOCUMENT_ACCEPT} className={`${inputClass} mt-1`} aria-describedby="file-hint file-error" data-testid="upload-file" />
        <p id="file-hint" className="mt-1 text-sm text-text-muted">
          {DOCUMENT_HINT}
        </p>
        <FieldError id="file-error" message={message} />
      </div>
      <FormError message={error} />
      <button type="submit" className={submitClass} disabled={pending} data-testid="upload-submit">
        {pending ? "Sending…" : "Send file"}
      </button>
    </form>
  );
}

const empty: NewHireDetails = {
  preferredName: "",
  address: { line1: "", line2: "", city: "", region: "", postalCode: "" },
  emergency: { name: "", relationship: "", phone: "" },
};

export function DetailsForm({ taskId, done, canCorrect, initial }: { taskId: string; done: boolean; canCorrect: boolean; initial: NewHireDetails | null }) {
  const { fields, error, pending, saved, send } = usePost(taskId);
  const [v, setV] = useState<NewHireDetails>(initial ? { ...initial, emergency: { ...initial.emergency, phone: formatPhone(initial.emergency.phone) } } : empty);
  const [blurred, setBlurred] = useState<Record<string, string | null>>({});
  if (!canCorrect) return <Done>The time to give or change these details has passed. Ask the church if something needs to change.</Done>;
  const set = (path: string, value: string) =>
    setV((cur) => {
      const next = structuredClone(cur);
      const [a, b] = path.split(".");
      if (b) (next as unknown as Record<string, Record<string, string>>)[a][b] = value;
      else (next as unknown as Record<string, string>)[a] = value;
      return next;
    });
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!pending) void send({ headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "details", ...v }) }, "We couldn't save your details. Try again.");
  }
  const field = (path: string, label: string, opts: { autoComplete: string; type?: string; inputMode?: "tel" | "text"; optional?: boolean }) => {
    const id = `d-${path.replace(".", "-")}`;
    const value = path.includes(".") ? (v as unknown as Record<string, Record<string, string>>)[path.split(".")[0]][path.split(".")[1]] : (v as unknown as Record<string, string>)[path];
    return (
      <div key={path}>
        <label htmlFor={id} className="font-bold">
          {label}
          {opts.optional ? <span className="font-normal text-text-muted"> (optional)</span> : null}
        </label>
        {opts.type === "tel" ? (
          <PhoneInput
            id={id}
            name={path}
            autoComplete={opts.autoComplete}
            required
            value={value}
            onValueChange={(next) => set(path, next)}
            onCheck={(message) => setBlurred((b) => ({ ...b, [path]: message }))}
            className={`${inputClass} mt-1`}
            aria-invalid={fields[path] || blurred[path] ? true : undefined}
            aria-describedby={fields[path] || blurred[path] ? `${id}-error` : undefined}
            data-testid={id}
          />
        ) : (
          <input
            id={id}
            name={path}
            type={opts.type ?? "text"}
            inputMode={opts.inputMode}
            autoComplete={opts.autoComplete}
            value={value}
            onChange={(e) => set(path, e.target.value)}
            className={`${inputClass} mt-1`}
            aria-invalid={fields[path] ? true : undefined}
            aria-describedby={fields[path] ? `${id}-error` : undefined}
            data-testid={id}
          />
        )}
        <FieldError id={`${id}-error`} message={fields[path] ?? blurred[path] ?? undefined} />
      </div>
    );
  };
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4" data-testid="details-form">
      {saved ? <Done>Saved. Thank you. You can change these until 30 days after your start date.</Done> : null}
      {done && !saved ? <p className="text-sm text-text-muted">Saved. You can change these until 30 days after your start date.</p> : null}
      <p className="text-sm text-text-muted">We only ask for these. Only the people who run onboarding can see them.</p>
      {field("preferredName", "Preferred name", { autoComplete: "nickname", optional: true })}
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">Mailing address</legend>
        {field("address.line1", "Street address", { autoComplete: "address-line1" })}
        {field("address.line2", "Apartment, suite, etc.", { autoComplete: "address-line2", optional: true })}
        {field("address.city", "City", { autoComplete: "address-level2" })}
        {field("address.region", "State", { autoComplete: "address-level1" })}
        {field("address.postalCode", "Postal code", { autoComplete: "postal-code", inputMode: "text" })}
      </fieldset>
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-2 text-lg font-bold">Emergency contact</legend>
        {field("emergency.name", "Their name", { autoComplete: "off" })}
        {field("emergency.relationship", "How they are related to you", { autoComplete: "off" })}
        {field("emergency.phone", "Their phone number", { autoComplete: "off", type: "tel", inputMode: "tel" })}
      </fieldset>
      <FormError message={error} />
      <button type="submit" className={submitClass} disabled={pending} data-testid="details-submit">
        {pending ? "Saving…" : done ? "Save changes" : "Save"}
      </button>
    </form>
  );
}
