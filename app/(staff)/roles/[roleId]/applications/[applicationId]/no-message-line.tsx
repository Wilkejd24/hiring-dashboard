"use client";

// Says that someone was declined and sent nothing by choice, with the way to change it.

import { textButton } from "@/components/controls/styles";
import { openProfileDialog } from "@/components/candidate/profile-dialogs";
import { formatDay } from "@/components/formatting/format";
import type { NoMessageView } from "@/data/access/messages";

export function NoMessageLine({ choice, canSend }: { choice: NoMessageView; canSend: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-sm" data-testid="profile-no-message">
      <p className="m-0">
        <b>Declined. No message sent, by choice</b>
        <span className="text-text-muted">
          {" "}
          · {choice.byName}, {formatDay(choice.at)}
        </span>
      </p>
      {canSend ? (
        <button type="button" className={`${textButton} max-[759px]:min-h-11`} onClick={() => openProfileDialog("message-after-all")}>
          Send a message after all
        </button>
      ) : null}
    </div>
  );
}
