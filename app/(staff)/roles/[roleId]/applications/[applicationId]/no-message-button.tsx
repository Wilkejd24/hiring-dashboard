"use client";

// "Don't send anything" on the profile's "Tell them the decision." line.

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { announceSaved } from "@/components/display/saved-message";
import { CONNECTION } from "@/components/forms/connection-error";
import { noMessageAction } from "../../../no-message-actions";

export function NoMessageButton({ applicationId, hasEmail, className }: { applicationId: string; hasEmail: boolean; className: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  function choose() {
    setError(null);
    start(async () => {
      try {
        const [result] = await noMessageAction([applicationId]);
        if (!result.ok) return setError(result.note ?? CONNECTION);
        announceSaved("Nothing will be sent");
        router.refresh();
      } catch {
        setError(CONNECTION);
      }
    });
  }
  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={choose}>
        {hasEmail ? "Don’t send anything" : "Don’t remind me to tell them"}
      </button>
      {error ? (
        <span role="alert" className="text-sm text-danger">
          {error}
        </span>
      ) : null}
    </>
  );
}
