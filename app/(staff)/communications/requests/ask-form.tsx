"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import Link from "@/app/ui/link";
import { button, input, textarea } from "@/app/ui/styles";
import { addDays, isDay } from "@/src/communications/days";
import { AUDIENCE_MAX, NOTICE_WEEKS, REQUEST_NOTE_MAX, WHAT_MAX, type RequestInput } from "@/src/communications/model";
import { ErrorBox } from "../../roles/ui";
import { useSave } from "../use-save";
import { changeRequestAction, sendRequestAction } from "./actions";

const noChange = () => () => {};

const field = "flex flex-col gap-1.5 text-sm font-semibold";
const tall = `${input} min-h-12 text-base`;
const choice = "flex min-h-12 cursor-pointer items-center gap-3 rounded-(--radius) border px-3 py-1 text-base font-semibold";

function Problem({ text }: { text?: string }) {
  return text ? (
    <span role="alert" className="text-[13px] text-danger-text">
      {text}
    </span>
  ) : null;
}

/** “Ask for something” and changing what was asked: one screen, phone first. The name comes from the sign-in. */
export function AskForm({ today, start, editing }: { today: string; start: RequestInput; editing?: { id: string; stamp: string } }) {
  const router = useRouter();
  const [value, setValue] = useState(start);
  const { save, pending, error } = useSave();
  const set = <K extends keyof RequestInput>(key: K, v: RequestInput[K]) => setValue((was) => ({ ...was, [key]: v }));
  const fields = error?.fields ?? {};
  // Until the page is live a press would send the form the browser's own way and lose it.
  const live = useSyncExternalStore(noChange, () => true, () => false);
  const close = value.when === "date" && isDay(value.date) && value.date >= today && value.date < addDays(today, NOTICE_WEEKS * 7);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (editing) save(() => changeRequestAction(editing.id, editing.stamp, value), null, () => router.push("/communications/requests?saved=1"));
    else save(() => sendRequestAction(value), null, () => router.push("/communications/requests?sent=1"));
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <h1>{editing ? "Change your request" : "Ask for something"}</h1>
        <Link href="/communications/requests" className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Cancel
        </Link>
      </div>

      <label className={field}>
        What is it?
        <input className={tall} value={value.what} maxLength={WHAT_MAX} onChange={(e) => set("what", e.target.value)} aria-invalid={fields.what ? true : undefined} />
        <Problem text={fields.what} />
      </label>

      <label className={field}>
        Who is it for?
        <input className={tall} value={value.audience} maxLength={AUDIENCE_MAX} onChange={(e) => set("audience", e.target.value)} aria-invalid={fields.audience ? true : undefined} />
        <Problem text={fields.audience} />
      </label>

      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
        <legend className="mb-1.5 text-sm font-semibold">When is it?</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["date", "On a date"],
              ["unsure", "Not sure yet"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className={`${choice} ${value.when === key ? "border-accent bg-accent-soft" : "border-border bg-surface"}`}>
              <input type="radio" name="when" className="size-4 shrink-0 accent-accent" checked={value.when === key} onChange={() => set("when", key)} />
              {label}
            </label>
          ))}
        </div>
        {value.when === "date" ? (
          <label className="mt-1 flex flex-col">
            <span className="sr-only">Date</span>
            <input type="date" className={tall} value={value.date} min={editing ? undefined : today} onChange={(e) => set("date", e.target.value)} aria-invalid={fields.date ? true : undefined} />
          </label>
        ) : null}
        <Problem text={fields.date} />
      </fieldset>

      {close ? (
        <p role="status" className="m-0 rounded-(--radius-lg) border border-warning-text/20 bg-warning-bg px-4 py-3 text-sm text-warning-text">
          That is less than {NOTICE_WEEKS} weeks away, which is the notice we need to promote something well. Send it anyway: we will do what we can.
        </p>
      ) : null}

      <label className={field}>
        Anything else? (optional)
        <textarea className={textarea} rows={3} value={value.note} maxLength={REQUEST_NOTE_MAX} onChange={(e) => set("note", e.target.value)} />
        <Problem text={fields.note} />
      </label>

      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <button type="submit" className={`${button()} min-h-12 w-full text-base`} disabled={pending || !live}>
        {pending ? "Sending…" : editing ? "Save changes" : "Send"}
      </button>
    </form>
  );
}
