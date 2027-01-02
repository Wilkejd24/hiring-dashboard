"use client";

// The Decline dialog's choice about telling the candidate, and the decision message it can send.

import { useEffect, useRef, useState } from "react";
import { v7 as uuidv7 } from "uuid";
import { defaultDecisionTemplate } from "@/data/comms/model";
import { draftMessageAction, retryMessageAction, sendMessageAction } from "@/app/(staff)/roles/message-actions";
import { shownStatus } from "@/components/messages/message-status-announcement";
import { CONNECTION } from "@/components/forms/connection-error";
import type { Candidate } from "./move-wording";
import type { TellInfo } from "./reason-dialog";

export type TellChoice = "now" | "batch" | "none";

export function useDeclineMessage({ candidate, tell, declining, defaultChoice }: { candidate: Candidate; tell: TellInfo | undefined; declining: boolean; defaultChoice: "now" | "batch" }) {
  const mayTell = declining && tell !== undefined && tell.canSend && tell.email !== null;
  // Without `tell` (a vote's offered move) there is nothing to send from here: later, or nothing.
  const initialChoice: TellChoice = tell ? defaultChoice : "batch";
  const [choice, setChoice] = useState<TellChoice>(initialChoice);
  const [messageId] = useState(() => uuidv7());
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [filled, setFilled] = useState({ subject: "", body: "" });
  const declineTemplate = mayTell && tell ? defaultDecisionTemplate(tell.templates, "declined") : null;
  const [drafting, setDrafting] = useState(declineTemplate !== null);
  const writing = mayTell && choice === "now";
  const sentNote = useRef("Declined and message sent");

  // E07-REQ-51: the Not moving forward template, filled for the candidate by the server, once when the dialog opens.
  const drafted = useRef(false);
  useEffect(() => {
    if (!declineTemplate || drafted.current) return;
    drafted.current = true;
    const template = declineTemplate;
    draftMessageAction(candidate.applicationId, template.id)
      .then((result) => {
        if (!result.ok) return;
        setTemplateId(template.id);
        setSubject(result.data.subject);
        setBody(result.data.body);
        setFilled({ subject: result.data.subject, body: result.data.body });
      })
      .catch(() => {})
      .finally(() => setDrafting(false));
  }, [declineTemplate, candidate.applicationId]);

  async function sendNow(recorded: boolean): Promise<{ error: string; recorded: boolean } | null> {
    try {
      const result = recorded
        ? await retryMessageAction(messageId)
        : await sendMessageAction(candidate.applicationId, { messageId, templateId, kind: "decision", subject, body });
      if (!result.ok) return { error: result.error.message, recorded };
      const status = shownStatus(result.data);
      if (status === "failed") return { error: "The message couldn't be sent.", recorded: true };
      sentNote.current =
        status === "sent"
          ? "Declined and message sent"
          : status === "scheduled"
            ? "Declined. The message goes in 5 minutes unless you cancel it on the profile."
            : "Declined. The message is recorded; sending isn't confirmed yet.";
      return null;
    } catch {
      return { error: CONNECTION, recorded };
    }
  }

  return { mayTell, writing, choice, setChoice, initialChoice, subject, setSubject, body, setBody, filled, drafting, sendNow, sentNote };
}

export type DeclineMessage = ReturnType<typeof useDeclineMessage>;
