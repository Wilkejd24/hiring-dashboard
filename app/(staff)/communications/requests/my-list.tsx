"use client";

import { useEffect, useState } from "react";
import { Chip } from "@/components/display/chip";
import Link from "@/components/controls/link";
import { button, link } from "@/components/controls/styles";
import { JOB_NAMES, NEED_LABELS } from "@/data/communications/request";
import type { MyRequestRow } from "@/data/access/communications-requests";
import { monthDay } from "@/data/communications/days";
import { whenWords } from "@/data/communications/request-words";
import { REQUEST_STATUS_WORDS } from "@/data/communications/model";
import { ErrorBox } from "@/components/forms/form-messages";
import { useSave } from "@/components/forms/use-save";
import { STATUS_CHIP } from "./status";
import { markAnswersSeenAction, takeBackRequestAction } from "./actions";

export function MyList({ requests }: { requests: MyRequestRow[] }) {
  // Kept as first shown: marking them seen reads the page again, and "New" should not vanish while it is being read.
  const [fresh] = useState(() => requests.filter((r) => r.unseen).map((r) => ({ id: r.id, stamp: r.stamp })));
  useEffect(() => {
    if (fresh.length > 0) void markAnswersSeenAction(fresh).catch(() => {});
  }, [fresh]);

  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {requests.map((r) => (
        <Request key={r.id} request={r} isNew={fresh.some((f) => f.id === r.id)} />
      ))}
    </ul>
  );
}

function Request({ request: r, isNew }: { request: MyRequestRow; isNew: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const { save, pending, error } = useSave();
  return (
    <li className="flex flex-col gap-2 rounded-(--radius-lg) border border-border bg-surface px-4 py-3 shadow-card" data-testid="my-request">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <h2 className="m-0 min-w-0 break-words text-base">
          <Link href={`/communications/requests/${r.id}`} className="text-text no-underline hover:underline">
            {r.what}
          </Link>
        </h2>
        <span className="flex gap-1.5">
          {isNew ? <Chip variant="accent">New</Chip> : null}
          <Chip variant={STATUS_CHIP[r.status]}>{REQUEST_STATUS_WORDS[r.status]}</Chip>
        </span>
      </div>
      <p className="m-0 break-words text-sm text-text-muted">
        {[r.audience && `For ${r.audience}`, whenWords(r.date, r.answers), r.status === "planned" ? "" : r.answers.needs.map((n) => NEED_LABELS[n]).join(", ")].filter(Boolean).join(" · ")}
      </p>
      {r.note ? <p className="m-0 whitespace-pre-wrap break-words text-sm">{r.note}</p> : null}
      {r.status === "planned" && (r.jobs.length > 0 || r.firstOut) ? (
        <ul className="m-0 list-none divide-y divide-divider border-t border-divider p-0 text-sm">
          {r.jobs.map((j) => (
            <Part key={j.id} name={JOB_NAMES[j.kind]}>
              {j.kind === "design" && r.draft ? <Chip variant="warning">Check the draft</Chip> : j.doneOn ? <Chip variant="success">Done</Chip> : <Chip>{j.dueOn ? `By ${monthDay(j.dueOn)}` : "Being made"}</Chip>}
            </Part>
          ))}
          {r.firstOut ? (
            <Part name="Telling people">
              <Chip>From {monthDay(r.firstOut)}</Chip>
            </Part>
          ) : null}
        </ul>
      ) : null}
      {r.status === "declined" ? (
        <p className="m-0 whitespace-pre-wrap break-words rounded-(--radius) bg-surface-subtle px-3 py-2 text-sm">
          <span className="font-semibold">Why: </span>
          {r.reason}
        </p>
      ) : null}
      {r.status === "removed" ? <p className="m-0 text-sm">It was on the plan and has since been removed.</p> : null}
      {r.status === "planned" || r.status === "asked" || r.asked ? (
        <Link href={`/communications/requests/${r.id}`} className={`${link} inline-flex min-h-11 items-center self-start text-sm`}>
          {r.asked ? "Answer the question" : r.draft ? "Check the draft" : "See where it stands"}<span className="sr-only">: {r.what}</span>
        </Link>
      ) : null}
      {r.status === "sent" || r.status === "asked" ? (
        confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">Take this request back?</span>
            <button type="button" disabled={pending} className={button({ variant: "danger", size: "sm" })} onClick={() => save(() => takeBackRequestAction(r.id, r.stamp), "Taken back")}>
              Yes, take back
            </button>
            <button type="button" disabled={pending} className={button({ variant: "secondary", size: "sm" })} onClick={() => setConfirming(false)}>
              Keep
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Link href={`/communications/requests/${r.id}/edit`} className={button({ variant: "secondary", size: "sm" })}>
              Change<span className="sr-only">: {r.what}</span>
            </Link>
            <button type="button" className={button({ variant: "ghost", size: "sm" })} onClick={() => setConfirming(true)}>
              Take back<span className="sr-only">: {r.what}</span>
            </button>
          </div>
        )
      ) : null}
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
    </li>
  );
}

function Part({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="font-semibold">{name}</span>
      {children}
    </li>
  );
}
