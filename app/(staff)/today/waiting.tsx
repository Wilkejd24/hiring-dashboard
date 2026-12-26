"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Avatar } from "@/components/display/avatar";
import { button } from "@/components/controls/styles";
import Link from "@/components/controls/link";
import type { TodayAction, TodayRow } from "@/data/hiring/today";
import { OfferedMoveButton } from "../roles/[roleId]/applications/[applicationId]/offered-move-button";
import { answerRequestAction, confirmRequestAction } from "../roles/[roleId]/applications/[applicationId]/offer-actions";
import { confirmedMessage } from "../roles/[roleId]/applications/[applicationId]/offered-actions";
import { DismissAlertButton } from "../needs-you/dismiss-alert-button";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { menuCountsChanged } from "@/components/menu/menu-counts";
import { laterAction } from "./actions";
import { useTodayDialogs } from "./dialogs";
import { actionClass, primaryClass } from "./looks";

/** "Waiting on you": one row per person, their most urgent line first, each with its own buttons and "Later". */
export function WaitingList({ rows }: { rows: TodayRow[] }) {
  return (
    <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
      {rows.map((r) => (
        <WaitingRow key={r.key} row={r} />
      ))}
    </ul>
  );
}

function laterInput(row: TodayRow) {
  const first = row.lines[0]!;
  const subject = row.person ? "application" : first.kind === "post_take_down" ? "job_board_post" : first.kind === "calendar_reconnect" ? "user" : "role";
  return { subject: subject as "application" | "role" | "job_board_post" | "user", id: first.subjectId, kinds: row.lines.map((l) => l.kind) };
}

/** One person's (or thing's) row. Home draws it with its module's icon and name (`lead`, `from`; story 19.2). */
export function WaitingRow({ row, lead, from }: { row: TodayRow; lead?: ReactNode; from?: string }) {
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [first, ...more] = row.lines;

  function later(undo: boolean) {
    setError(null);
    startSaving(async () => {
      try {
        const result = await laterAction(laterInput(row), undo);
        if (!result.ok) return setError(result.error.message);
        setHidden(!undo);
        // Nothing is redrawn, so the menu's number is asked for again here.
        menuCountsChanged();
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  if (hidden) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm text-text-muted max-[759px]:px-4" data-testid="today-hidden">
        <span role="status">Hidden until tomorrow morning: {first!.sentence}</span>
        <button type="button" className={button({ variant: "ghost", size: "sm" })} disabled={saving} onClick={() => later(true)} data-testid="today-undo">
          Undo
        </button>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
      </li>
    );
  }

  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="today-row">
      <div className="flex gap-3 min-[760px]:items-center">
        {lead ?? (row.person ? <Avatar name={row.person.name} id={row.person.applicationId} size={40} /> : null)}
        <div className="flex min-w-0 flex-1 flex-col gap-3 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5" data-testid="today-line" data-kind={first!.kind}>
            <p className="m-0 break-words font-semibold">
              {row.person ? (
                // A new hire's answer opens their onboarding page, where it is read; every other line opens the profile.
                <Link href={first!.kind === "quick_word" ? `/onboarding/${row.person.applicationId}` : `/roles/${row.person.roleId}/applications/${row.person.applicationId}`} prefetch={false} className="text-text no-underline hover:underline">
                  {first!.sentence}
                </Link>
              ) : (
                first!.sentence
              )}
            </p>
            {first!.detail || from ? <p className="m-0 break-words text-sm text-text-muted">{[from, first!.detail].filter(Boolean).join(" · ")}</p> : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Actions row={row} actions={first!.actions} />
            <button type="button" className={`${button({ variant: "ghost" })} text-text-muted`} disabled={saving} onClick={() => later(false)} data-testid="today-later">
              Later<span className="sr-only">: {first!.sentence}</span>
            </button>
          </div>
        </div>
      </div>
      {more.length > 0 ? (
        <ul className={`m-0 mt-2 flex list-none flex-col gap-2 p-0 max-[759px]:pl-0 ${lead ? "pl-8" : "pl-13"}`}>
          {more.map((line, i) => (
            <li key={`${line.kind}:${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="today-line" data-kind={line.kind}>
              <span className="min-w-0 break-words">
                Also: {line.sentence}
                {line.detail ? <span className="text-text-muted"> · {line.detail}</span> : null}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <Actions row={row} actions={line.actions} small />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </li>
  );
}

function Actions({ row, actions, small = false }: { row: TodayRow; actions: TodayAction[]; small?: boolean }) {
  const dialogs = useTodayDialogs();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const look = actionClass(small);
  const strong = primaryClass(small);
  const person = row.person;

  function run(work: () => Promise<string | null>) {
    setError(null);
    startTransition(async () => {
      try {
        setError(await work());
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  const confirm = (interviewId: string) =>
    run(async () => {
      const result = await confirmRequestAction(interviewId);
      if (!result.ok) return result.error.message;
      announceSaved(confirmedMessage(result.data));
      return null;
    });
  const answer = (interviewId: string, value: "confirmed" | "declined") =>
    run(async () => {
      const result = await answerRequestAction(interviewId, value);
      if (!result.ok) return result.error.message;
      if (result.data.kind === "unbooked") return `Everyone confirmed, but it isn't booked: ${result.data.message}`;
      announceSaved(result.data.kind === "booked" ? "Everyone confirmed. Invites sent." : "Answer saved");
      return null;
    });

  return (
    <>
      {actions.map((a, i) => {
        switch (a.act) {
          case "link":
            return (
              <Link key={i} href={a.href} prefetch={a.prefetch} className={look} data-testid="today-action">
                {a.label}
              </Link>
            );
          case "confirm":
            return (
              <button key={i} type="button" className={strong} disabled={pending} onClick={() => confirm(a.interviewId)} data-testid="today-confirm">
                {pending ? "Confirming…" : "Confirm"}
              </button>
            );
          case "answer":
            return (
              <span key={i} className="contents">
                <button type="button" className={look} disabled={pending} onClick={() => answer(a.interviewId, "declined")} data-testid="ask-decline">
                  Doesn&apos;t work
                </button>
                <button type="button" className={strong} disabled={pending} onClick={() => answer(a.interviewId, "confirmed")} data-testid="ask-confirm">
                  Confirm
                </button>
              </span>
            );
          case "dismiss":
            return <DismissAlertButton key={i} interviewId={a.interviewId} label={`for ${person!.name}`} />;
          case "move":
            return <OfferedMoveButton key={i} candidate={{ applicationId: person!.applicationId, name: person!.name, firstName: person!.name.split(/\s+/)[0]!, stageText: a.stageText }} offer={{ kind: "stage", stage: a.stage }} reason={a.reason} />;
          default:
            return (
              <button
                key={i}
                type="button"
                className={look}
                disabled={dialogs.busy}
                data-testid="today-action"
                onClick={() => {
                  if (a.act === "message") dialogs.open({ kind: "message", person: person!, decision: a.decision });
                  else if (a.act === "note") dialogs.open({ kind: "note", person: person! });
                  else if (a.act === "offer_times") dialogs.open({ kind: "offer", person: person!, interviewId: a.interviewId, title: a.title });
                  else dialogs.open({ kind: "hire", person: person!, stageText: a.stageText, reason: a.reason });
                }}
              >
                {a.act === "note" ? "Add note" : a.act === "hire" ? "Record hire…" : a.label}
              </button>
            );
        }
      })}
      {error ? (
        <span className="basis-full">
          <ErrorBox>{error}</ErrorBox>
        </span>
      ) : null}
    </>
  );
}
