"use client";

import Link from "@/app/ui/link";
import { useState, useTransition } from "react";
import type { MyAsk } from "@/src/access/interview-answers";
import { Card } from "@/app/ui/card";
import { answerRequestAction } from "../roles/[roleId]/applications/[applicationId]/offer-actions";
import { announceSaved, ErrorBox, primaryButton, secondaryButton } from "../roles/ui";

/** Story 15.3 (E15-REQ-21): the interview times waiting for the signed-in person's answer. */
export function InterviewAsksCard({ asks }: { asks: MyAsk[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (asks.length === 0) return null;

  function answer(interviewId: string, value: "confirmed" | "declined") {
    setError(null);
    startTransition(async () => {
      try {
        const result = await answerRequestAction(interviewId, value);
        if (!result.ok) return setError(result.error.message);
        if (result.data.kind === "unbooked") return setError(`Everyone confirmed, but it isn't booked: ${result.data.message}`);
        announceSaved(result.data.kind === "booked" ? "Everyone confirmed. Invites sent." : "Answer saved");
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  return (
    <Card title="Can you make these interviews?" count={asks.length} data-testid="needs-you-asks">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {asks.map((a) => (
          <li key={a.interviewId} className="flex flex-col gap-2" data-testid="needs-you-ask">
            <p className="m-0 text-sm">
              <Link href={`/roles/${a.roleId}/applications/${a.applicationId}`} className="font-semibold text-text underline-offset-4">
                {a.candidateName}
              </Link>{" "}
              · {a.roleTitle}
              <br />
              {a.backupRound ? "Backup time: " : ""}
              {a.when}, {a.lengthMinutes} minutes
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={primaryButton} disabled={pending} data-testid="ask-confirm" onClick={() => answer(a.interviewId, "confirmed")}>
                Confirm
              </button>
              <button type="button" className={secondaryButton} disabled={pending} data-testid="ask-decline" onClick={() => answer(a.interviewId, "declined")}>
                Doesn&apos;t work
              </button>
            </div>
          </li>
        ))}
      </ul>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </Card>
  );
}
