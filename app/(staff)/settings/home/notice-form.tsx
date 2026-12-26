"use client";

import { useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import { NOTICE_LINE_MAX, NOTICE_TITLE_MAX, type PortalNotice } from "@/data/core/portal-model";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { removePortalNoticeAction, savePortalNoticeAction } from "./actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

const label = "mb-1 block text-sm font-semibold";

export function NoticeForm({ notice, today }: { notice: PortalNotice | null; today: string }) {
  const [title, setTitle] = useState(notice?.title ?? "");
  const [line, setLine] = useState(notice?.line ?? "");
  const [lastDay, setLastDay] = useState(notice?.lastDay ?? "");
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const [kept, setKept] = useState({ title, line, lastDay });
  useUnsavedGuard(useChanged({ title, line, lastDay }, kept) && !pending, "Discard your unsaved notice?");
  const fields = error?.fields ?? {};
  const ended = Boolean(notice?.lastDay && notice.lastDay < today);
  const described = (key: string, hint?: string) => ({
    "aria-invalid": fields[key] ? true : undefined,
    "aria-describedby": [hint, fields[key] ? `notice-${key}-error` : null].filter(Boolean).join(" ") || undefined,
  });
  const failed = (result: { error: { message: string; fields?: Record<string, string> } } | null) =>
    setError({ message: result?.error.message ?? COULD_NOT_SAVE, fields: result?.error.fields ?? {} });

  function remove() {
    if (!window.confirm("Remove the pinned notice from Home?")) return;
    setError(null);
    startTransition(async () => {
      const result = await removePortalNoticeAction().catch(() => null);
      if (result?.ok) {
        setTitle("");
        setLine("");
        setLastDay("");
        setKept({ title: "", line: "", lastDay: "" });
        announceSaved("Notice removed");
      } else failed(result);
    });
  }

  return (
    <Card title="Pinned notice" data-testid="portal-notice-settings">
      <form
        className="flex max-w-[60ch] flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          startTransition(async () => {
            const result = await savePortalNoticeAction({ title, line, lastDay }).catch(() => null);
            if (!result?.ok) return failed(result);
            setKept({ title, line, lastDay });
            announceSaved("Notice pinned");
          });
        }}
      >
        <p className="m-0 text-sm text-text-muted">
          {ended ? "This notice's last day has passed, so Home no longer shows it." : "One notice at a time, at the top of Home."}
        </p>
        <div>
          <label htmlFor="notice-title" className={label}>
            Title
          </label>
          <input id="notice-title" className={inputClass} value={title} maxLength={NOTICE_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} {...described("title")} />
          <FieldError id="notice-title-error" message={fields.title} />
        </div>
        <div>
          <label htmlFor="notice-line" className={label}>
            More (optional)
          </label>
          <input id="notice-line" className={inputClass} value={line} maxLength={NOTICE_LINE_MAX} onChange={(e) => setLine(e.target.value)} {...described("line")} />
          <FieldError id="notice-line-error" message={fields.line} />
        </div>
        <div>
          <label htmlFor="notice-lastDay" className={label}>
            Last day (optional)
          </label>
          <input id="notice-lastDay" type="date" className={`${inputClass} max-w-56`} value={lastDay} min={today} onChange={(e) => setLastDay(e.target.value)} {...described("lastDay", "notice-lastDay-hint")} />
          <p id="notice-lastDay-hint" className="mt-1 text-[13px] text-text-muted">
            After this day the notice goes away by itself.
          </p>
          <FieldError id="notice-lastDay-error" message={fields.lastDay} />
        </div>
        {error ? <ErrorBox>{error.message}</ErrorBox> : null}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" className={primaryButton} disabled={pending || title.trim() === ""}>
            {pending ? "Saving…" : "Save notice"}
          </button>
          {notice ? (
            <button type="button" className={textButton} onClick={remove} disabled={pending}>
              Remove notice
            </button>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
