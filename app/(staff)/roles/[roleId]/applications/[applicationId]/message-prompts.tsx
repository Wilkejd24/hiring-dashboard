"use client";

// Offers a message after a decline, a hire or a stage move. Nothing is sent without the person pressing Send.

import { useEffect, useState, type RefObject } from "react";
import type { TemplateOption } from "@/data/access/messages";
import { defaultDecisionTemplate, type SendableMessageKind } from "@/data/comms/model";
import { Dialog } from "@/components/dialogs/dialog";
import { primaryButton, textButton } from "@/components/controls/styles";
import { DECISION_EVENT, STAGE_MOVE_EVENT, type DecisionAnnounced, type StageMoveAnnounced } from "@/components/candidate/move-announcements";
import type { ProfileActionsProps } from "./profile-actions-props";

export function useMessagePrompts(latest: RefObject<ProfileActionsProps>) {
  // E05-REQ-45: the outcome's template, or none (the message opens empty).
  const [prompt, setPrompt] = useState<{ template: TemplateOption | null } | null>(null);
  // Story 9.6 (E09-REQ-24): after a move to a stage with a suggested template, "Send {template name}?".
  const [suggest, setSuggest] = useState<TemplateOption | null>(null);

  // E05-REQ-38: after a decline or a hire the profile offers a decision message (the Move dialog announces it).
  useEffect(() => {
    const onDecision = (e: Event) => {
      const { applicationId, outcome } = (e as CustomEvent<DecisionAnnounced>).detail;
      const now = latest.current;
      if (applicationId !== now.applicationId || !now.can.message || !now.email || now.told || now.noMessage) return;
      setPrompt({ template: defaultDecisionTemplate(now.templates, outcome) });
    };
    window.addEventListener(DECISION_EVENT, onDecision);
    return () => window.removeEventListener(DECISION_EVENT, onDecision);
  }, [latest]);

  useEffect(() => {
    const onMove = (e: Event) => {
      const { applicationId, stageId } = (e as CustomEvent<StageMoveAnnounced>).detail;
      const now = latest.current;
      if (applicationId !== now.applicationId || !now.can.message || !now.email) return;
      const suggestedId = now.stages.find((s) => s.id === stageId)?.suggestedTemplateId;
      // A retired template is not in the list, so nothing is offered for it.
      const template = suggestedId ? now.templates.find((t) => t.id === suggestedId) : undefined;
      if (template) setSuggest(template);
    };
    window.addEventListener(STAGE_MOVE_EVENT, onMove);
    return () => window.removeEventListener(STAGE_MOVE_EVENT, onMove);
  }, [latest]);

  return { prompt, setPrompt, suggest, setSuggest };
}

export function MessagePromptDialogs({
  p,
  prompt,
  setPrompt,
  suggest,
  setSuggest,
  setStartWith,
  setMessage,
}: ReturnType<typeof useMessagePrompts> & {
  p: ProfileActionsProps;
  setStartWith: (value: { templateId: string | null; kind: SendableMessageKind }| null) => void;
  setMessage: (open: boolean) => void;
}) {
  return (
    <>
      {p.can.message && p.email ? (
        <Dialog open={suggest !== null} onClose={() => setSuggest(null)} title={suggest ? `Send ${suggest.name}?` : ""} testId="stage-suggestion">
          <p className="text-base">
            This stage suggests the {suggest?.name} message for {p.candidate.firstName}. It opens filled in for you to edit; nothing is sent until you press Send.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={`${textButton} min-h-11`} onClick={() => setSuggest(null)}>
              Not now
            </button>
            <button
              type="button"
              className={`${primaryButton} min-h-11`}
              onClick={() => {
                setStartWith(suggest ? { templateId: suggest.id, kind: suggest.kind } : null);
                setSuggest(null);
                setMessage(true);
              }}
            >
              {suggest ? `Open ${suggest.name}` : "Open"}
            </button>
          </div>
        </Dialog>
      ) : null}
      {p.can.message && p.email ? (
        <Dialog open={prompt !== null} onClose={() => setPrompt(null)} title="Send a decision message?" testId="decision-prompt">
          <p className="text-base">
            Let {p.candidate.firstName} know the decision.{" "}
            {prompt?.template
              ? `The message opens with the ${prompt.template.name} template for you to edit.`
              : "There's no template for this decision, so the message opens empty for you to write."}
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={textButton} onClick={() => setPrompt(null)}>
              Not now
            </button>
            <button
              type="button"
              className={primaryButton}
              onClick={() => {
                setStartWith({ templateId: prompt?.template?.id ?? null, kind: "decision" });
                setPrompt(null);
                setMessage(true);
              }}
            >
              Write decision message
            </button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
