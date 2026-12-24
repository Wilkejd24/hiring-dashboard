"use client";

import { useState } from "react";
import { Chip } from "@/app/ui/chip";
import Link from "@/app/ui/link";
import { button, textarea } from "@/app/ui/styles";
import type { WaitingRequest } from "@/src/access/communication-requests";
import { addDays, longDay } from "@/src/communications/days";
import { NOTICE_WEEKS, REASON_MAX } from "@/src/communications/model";
import { ErrorBox } from "../roles/ui";
import { declineRequestAction } from "./requests/actions";
import { useSave } from "./use-save";

export function WaitingList({ today, requests }: { today: string; requests: WaitingRequest[] }) {
  if (requests.length === 0) return null;
  return (
    <section aria-labelledby="requests-waiting" className="flex flex-col gap-2" data-testid="requests-waiting">
      <h2 id="requests-waiting" className="m-0 text-base">
        Requests waiting ({requests.length})
      </h2>
      <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
        {requests.map((r) => (
          <Waiting key={r.id} request={r} short={r.date !== null && r.date < addDays(today, NOTICE_WEEKS * 7)} />
        ))}
      </ul>
    </section>
  );
}

function Waiting({ request: r, short }: { request: WaitingRequest; short: boolean }) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const { save, pending, error } = useSave();
  return (
    <li className="flex flex-col gap-2 px-4 py-3" data-testid="waiting-request">
      <div className="flex flex-col gap-2 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="m-0 flex flex-wrap items-center gap-x-2 break-words font-semibold">
            {r.what}
            {short ? <Chip variant="warning">Under {NOTICE_WEEKS} weeks</Chip> : null}
          </p>
          <p className="m-0 break-words text-sm text-text-muted">
            {r.asker} asked · for {r.audience} · {r.date ? longDay(r.date) : "Date not sure yet"}
          </p>
          {r.note ? <p className="m-0 whitespace-pre-wrap break-words text-sm">{r.note}</p> : null}
        </div>
        {declining ? null : (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href={`/communications/add?request=${r.id}`} className={button({ size: "sm" })}>
              Put it on the plan<span className="sr-only">: {r.what}</span>
            </Link>
            <button type="button" className={button({ variant: "secondary", size: "sm" })} onClick={() => setDeclining(true)}>
              Not this time<span className="sr-only">: {r.what}</span>
            </button>
          </div>
        )}
      </div>
      {declining ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save(() => declineRequestAction(r.id, r.stamp, reason), "Answer sent");
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Why not this time? {r.asker} will see this.
            <textarea className={textarea} rows={3} value={reason} maxLength={REASON_MAX} autoFocus onChange={(e) => setReason(e.target.value)} aria-invalid={error?.fields.reason ? true : undefined} />
          </label>
          {error?.fields.reason ? (
            <span role="alert" className="text-[13px] text-danger-text">
              {error.fields.reason}
            </span>
          ) : null}
          <div className="flex gap-2">
            <button type="submit" className={button({ size: "sm" })} disabled={pending}>
              {pending ? "Saving…" : "Say not this time"}
            </button>
            <button type="button" className={button({ variant: "ghost", size: "sm" })} disabled={pending} onClick={() => setDeclining(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      {error && !error.fields.reason ? <ErrorBox>{error.message}</ErrorBox> : null}
    </li>
  );
}
