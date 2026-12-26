"use client";

import { useId, useState } from "react";
import { Card } from "@/components/display/card";
import { button, textarea } from "@/components/controls/styles";
import type { ActionResult } from "@/data/core/result";
import { parseReportEmails } from "@/data/receipts/report-emails";
import { ErrorBox } from "@/components/forms/form-messages";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { useSave } from "@/app/(staff)/settings/receipts/use-save";

/** "Send reports to" (story 21.11): the same form for one's own addresses and, in Settings, the church's. */
export function ReportEmailsForm({ emails, hint, save: send }: { emails: string[]; hint: string; save: (emails: string) => Promise<ActionResult<{ count: number }>> }) {
  const [value, setValue] = useState(emails.join(", "));
  const [problem, setProblem] = useState("");
  const [kept, setKept] = useState(value);
  const { save, pending, error } = useSave();
  useUnsavedGuard(useChanged(value, kept) && !pending, "Discard your changes to these addresses?");
  const hintId = useId();
  return (
    <Card>
      <form
        className="flex max-w-[60ch] flex-col gap-3"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = parseReportEmails(value);
          if ("problem" in parsed) return setProblem(parsed.problem);
          setProblem("");
          setValue(parsed.list.join(", "));
          save(() => send(value), parsed.list.length ? "Saved" : "Removed", () => setKept(parsed.list.join(", ")));
        }}
      >
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Email addresses
          <textarea className={textarea} rows={2} inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={hintId} placeholder="office@example.org" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        <p id={hintId} className="text-sm text-text-muted">
          {hint}
        </p>
        {problem || error ? <ErrorBox>{problem || error!.message}</ErrorBox> : null}
        <button type="submit" className={`${button({ variant: "primary" })} min-h-11 self-start`} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </form>
    </Card>
  );
}
