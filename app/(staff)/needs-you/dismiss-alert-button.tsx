"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { button } from "@/components/controls/styles";
import { dismissInterviewAlertAction } from "./alert-actions";

/** E14-REQ-31: "Dismiss" on a "Changed in Google Calendar" item. */
export function DismissAlertButton({ interviewId, label }: { interviewId: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-start gap-1">
      <button
        type="button"
        className={button({ variant: "ghost", size: "sm" })}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await dismissInterviewAlertAction(interviewId);
            if (result.ok) router.refresh();
            else setError(result.error.message);
          })
        }
        data-testid="interview-alert-dismiss"
      >
        Dismiss<span className="sr-only"> {label}</span>
      </button>
      {error ? (
        <span role="alert" className="text-[13px] text-danger-text">
          {error}
        </span>
      ) : null}
    </span>
  );
}
