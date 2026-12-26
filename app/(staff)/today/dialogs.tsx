"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { defaultDecisionTemplate } from "@/data/comms/model";
import type { TodayPerson } from "@/data/hiring/today";
import { HiredDialog } from "../roles/[roleId]/applications/[applicationId]/hired-dialog";
import { SendMessageDialog } from "../roles/[roleId]/applications/[applicationId]/send-message-dialog";
import { NoteDialog } from "../roles/[roleId]/applications/[applicationId]/note-dialog";
import { ScheduleInterviewDialog } from "../roles/[roleId]/applications/[applicationId]/schedule-interview-dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { SavedMessage } from "@/components/display/saved-message";
import { todayDialogAction, type TodayDialogData } from "./actions";

/**
 * The candidate's existing dialogs, opened over Today. They live here, above
 * the list, so a dialog stays up when its row leaves the list after a save.
 */
export type TodayDialog =
  | { kind: "message"; person: TodayPerson; decision: "declined" | "withdrew" | "hired" | null }
  | { kind: "note"; person: TodayPerson }
  | { kind: "offer"; person: TodayPerson; interviewId: string; title: string }
  | { kind: "hire"; person: TodayPerson; stageText: string; reason: string };

type Open = { dialog: TodayDialog; data: TodayDialogData; key: number };

const Context = createContext<{ open: (d: TodayDialog) => void; busy: boolean }>({ open: () => {}, busy: false });
export const useTodayDialogs = () => useContext(Context);

export function TodayDialogs({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Open | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => setCurrent(null);

  async function open(dialog: TodayDialog) {
    setError(null);
    setBusy(true);
    try {
      const result = await todayDialogAction(dialog.person.applicationId);
      if (result.ok) setCurrent({ dialog, data: result.data, key: Date.now() });
      else setError(result.error.message);
    } catch {
      setError("Couldn't open that. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const d = current?.dialog;
  const data = current?.data;
  return (
    <Context.Provider value={{ open, busy }}>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {children}
      <SavedMessage />
      {d?.kind === "message" && data ? (
        data.email ? (
          <SendMessageDialog
            key={current!.key}
            open
            onClose={close}
            applicationId={d.person.applicationId}
            templates={data.templates}
            email={data.email}
            initialTemplateId={d.decision && d.decision !== "withdrew" ? (defaultDecisionTemplate(data.templates, d.decision)?.id ?? null) : null}
            initialKind={d.decision ? "decision" : "update"}
          />
        ) : null
      ) : null}
      {d?.kind === "note" && data ? <NoteDialog key={current!.key} open onClose={close} applicationId={d.person.applicationId} people={data.mentionable} /> : null}
      {d?.kind === "offer" && data ? (
        <ScheduleInterviewDialog
          key={current!.key}
          open
          onClose={close}
          applicationId={d.person.applicationId}
          stageName={d.title}
          candidateName={d.person.name}
          hasEmail={Boolean(data.email)}
          offerAgain={{ interviewId: d.interviewId }}
        />
      ) : null}
      {d?.kind === "hire" ? (
        <HiredDialog
          key={current!.key}
          open
          candidate={{ applicationId: d.person.applicationId, name: d.person.name, firstName: d.person.name.split(/\s+/)[0]!, stageText: d.stageText }}
          initialReason={d.reason}
          onClose={close}
        />
      ) : null}
    </Context.Provider>
  );
}
