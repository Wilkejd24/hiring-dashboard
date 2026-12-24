"use client";

import { useState } from "react";
import { Chip } from "@/app/ui/chip";
import { ExternalLink } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button, input, link as linkStyle } from "@/app/ui/styles";
import { monthDay } from "@/src/communications/days";
import type { ShownJob } from "@/src/access/communication-answers";
import { ErrorBox } from "../../roles/ui";
import { useSave } from "../use-save";
import { removeJobAction, setJobDoneAction } from "./actions";
import { DesignChip } from "./design-chip";

/** One thing being made: who has it, by when, and for them a way to say it is done. `title` links to its request. */
export function JobItem({ job, name, title, today, canChange, canRemove = false, showOwner }: { job: ShownJob; name: string; title?: string; today: string; canChange: boolean; canRemove?: boolean; showOwner: boolean }) {
  const [finishing, setFinishing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [url, setUrl] = useState("");
  const { save, pending, error } = useSave();
  const late = job.doneOn === null && job.dueOn !== null && job.dueOn < today;
  const of = <span className="sr-only">: {title ? `${name}, ${title}` : name}</span>;
  return (
    <li className="flex flex-col gap-2 px-4 py-3" data-testid="job">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-40">
          {title ? (
            <Link href={`/communications/requests/${job.requestId}`} className="block break-words font-semibold text-text no-underline hover:underline">
              {title}
            </Link>
          ) : null}
          <span className={title ? "text-sm text-text-muted" : "font-semibold"}>{name}</span>
          {showOwner ? <span className="text-sm text-text-muted"> · {job.owner}</span> : null}
        </div>
        {job.step && !job.doneOn ? <DesignChip step={job.step} /> : job.doneOn ? <Chip variant="success">{job.step ? "Approved" : "Done"}</Chip> : job.dueOn ? <Chip variant={late ? "warning" : "neutral"}>{late ? `Late, was ${monthDay(job.dueOn)}` : `By ${monthDay(job.dueOn)}`}</Chip> : <Chip>No day set</Chip>}
        {/* A design is done by approving its draft, on its own card (story 22.7). */}
        {canChange && !finishing && job.step === null ? (
          job.doneOn ? (
            <button type="button" disabled={pending} className={button({ variant: "ghost", size: "sm" })} onClick={() => save(() => setJobDoneAction(job.id, { done: false, link: "" }), "Saved")}>
              Not done yet{of}
            </button>
          ) : (
            <button type="button" className={button({ variant: "secondary", size: "sm" })} onClick={() => setFinishing(true)}>
              It’s done{of}
            </button>
          )
        ) : null}
        {canRemove && !finishing && !job.doneOn && !removing ? (
          <button type="button" className={button({ variant: "ghost", size: "sm" })} onClick={() => setRemoving(true)}>
            Remove{of}
          </button>
        ) : null}
      </div>
      {removing ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{job.step ? "Remove the design and its brief?" : "Remove this?"}</span>
          <button type="button" disabled={pending} className={button({ variant: "danger", size: "sm" })} onClick={() => save(() => removeJobAction(job.id), "Removed")}>
            Yes, remove
          </button>
          <button type="button" disabled={pending} className={button({ variant: "secondary", size: "sm" })} onClick={() => setRemoving(false)}>
            Keep
          </button>
        </div>
      ) : null}
      {job.link ? (
        <a href={job.link} target="_blank" rel="noopener noreferrer" className={`${linkStyle} inline-flex min-h-11 items-center gap-1.5 self-start break-all text-sm`}>
          <ExternalLink size={16} className="shrink-0" />
          {job.kind === "signup" ? "Open the sign-up page" : "Open it"}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
      {finishing ? (
        <form
          className="flex flex-col gap-2"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            save(() => setJobDoneAction(job.id, { done: true, link: url }), "Marked done", () => setFinishing(false));
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {job.kind === "signup" ? "The link people sign up with" : "Link to it (optional)"}
            <input className={input} type="url" value={url} maxLength={500} autoFocus placeholder="https://" onChange={(e) => setUrl(e.target.value)} aria-invalid={error?.fields.link ? true : undefined} />
          </label>
          {error?.fields.link ? (
            <span role="alert" className="text-[13px] text-danger-text">
              {error.fields.link}
            </span>
          ) : null}
          <div className="flex gap-2">
            <button type="submit" disabled={pending} className={button({ size: "sm" })}>
              {pending ? "Saving…" : "Mark it done"}
            </button>
            <button type="button" disabled={pending} className={button({ variant: "ghost", size: "sm" })} onClick={() => setFinishing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      {error && !error.fields.link ? <ErrorBox>{error.message}</ErrorBox> : null}
    </li>
  );
}
