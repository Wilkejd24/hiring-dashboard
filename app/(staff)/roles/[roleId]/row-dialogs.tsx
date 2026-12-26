"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { button as buttonLook, secondaryButton, textButton } from "@/components/controls/styles";
import type { RowDialog, RowDialogData } from "@/data/access/row-actions";
import type { RowActionKey } from "@/data/hiring/row-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox } from "@/components/forms/form-messages";
import { ArchiveDialog } from "./applications/[applicationId]/archive-controls";
import { DocumentViewer } from "./applications/[applicationId]/document-viewer";
import { HiredDialog } from "./applications/[applicationId]/hired-dialog";
import { SendMessageDialog } from "./applications/[applicationId]/send-message-dialog";
import { moves, type Candidate, type Move } from "./applications/[applicationId]/move-wording";
import { ReasonDialog } from "./applications/[applicationId]/reason-dialog";
import { NoteDialog } from "./applications/[applicationId]/note-dialog";
import { downloadDocument } from "./applications/[applicationId]/overview-document";
import { ScheduleInterviewDialog } from "./applications/[applicationId]/schedule-interview-dialog";
import { MoveToDialog, stageMove, type StageOption } from "./move-to-dialog";
import type { RowPerson } from "./row-actions";
import { openRowDialogAction } from "./row-actions-server";

/** Story 17.3: the candidate page's own dialogs, opened over the list. */

const candidateOf = (person: RowPerson): Candidate => ({
  applicationId: person.id,
  name: person.name,
  firstName: person.name.trim().split(/\s+/)[0] ?? person.name,
  stageText: person.stageText,
});

export function RowDialogs({
  roleId,
  person,
  action,
  stages,
  onClose,
  onArchived,
}: {
  roleId: string;
  person: RowPerson;
  action: RowActionKey;
  stages: StageOption[];
  onClose: () => void;
  onArchived: () => void;
}) {
  // "Remove…" asks which is meant before anything is read.
  const [removing, setRemoving] = useState<"decline" | "remove" | null>(null);

  if (action === "interview") {
    return (
      <ScheduleInterviewDialog open onClose={onClose} applicationId={person.id} stageName={person.stageText} candidateName={person.name} hasEmail={person.hasEmail} />
    );
  }
  if (action === "move") return <MoveFlow roleId={roleId} person={person} stages={stages} onClose={onClose} />;
  if (action === "remove" && !removing) {
    const choice = "flex w-full flex-col items-start gap-1 rounded-(--radius) border border-border-strong p-3 text-left hover:bg-surface-subtle";
    return (
      <Dialog open onClose={onClose} title={`Remove ${person.name}?`} testId="remove-dialog">
        <div className="flex flex-col gap-2">
          {person.actions.includes("decline") ? (
            <button type="button" className={choice} onClick={() => setRemoving("decline")}>
              <span className="font-semibold">No longer being considered</span>
              <span className="text-sm text-text-muted">Decline them. Their record is kept, and a message is sent only if you choose to send one.</span>
            </button>
          ) : null}
          <button type="button" className={choice} onClick={() => setRemoving("remove")}>
            <span className="font-semibold">Added by mistake</span>
            <span className="text-sm text-text-muted">Archive them. This hides them from every role they applied for. You can undo it.</span>
          </button>
        </div>
        <div className="mt-4 flex justify-end">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
        </div>
      </Dialog>
    );
  }
  const dialog = (action === "remove" ? removing : action) as RowDialog;
  return <Fetched roleId={roleId} person={person} dialog={dialog} onClose={onClose} onArchived={onArchived} />;
}

/** One authorised read on open, then the dialog that asked for it. */
function Fetched({
  roleId,
  person,
  dialog,
  onClose,
  onArchived,
}: {
  roleId: string;
  person: RowPerson;
  dialog: RowDialog;
  onClose: () => void;
  onArchived: () => void;
}) {
  const router = useRouter();
  const [data, setData] = useState<RowDialogData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    openRowDialogAction(roleId, person.id, dialog).then(
      (result) => {
        if (result.ok) return setData(result.data);
        setError(result.error.message);
        router.refresh();
      },
      () => setError("Couldn't reach the dashboard. Check your connection and try again."),
    );
  }, [roleId, person.id, dialog, router]);

  if (!data) {
    return (
      <Dialog open onClose={onClose} title={person.name} testId="row-opening">
        {error ? <ErrorBox>{error}</ErrorBox> : <p role="status" className="text-base text-text-muted">Opening…</p>}
        <div className="mt-4 flex justify-end">
          <button type="button" className={error ? secondaryButton : buttonLook({ variant: "ghost" })} onClick={onClose}>
            {error ? "Close" : "Cancel"}
          </button>
        </div>
      </Dialog>
    );
  }

  const candidate = { ...candidateOf(person), name: data.name, stageText: data.stageText };
  switch (dialog) {
    case "note":
      return <NoteDialog open onClose={onClose} applicationId={person.id} people={data.mentionable} />;
    case "message":
      return <SendMessageDialog open onClose={onClose} applicationId={person.id} templates={data.templates} email={data.email!} />;
    case "resume":
      return (
        <DocumentViewer
          documents={data.documents}
          index={index}
          applicantName={data.name}
          onIndex={setIndex}
          onClose={onClose}
          onDownload={(doc) => void downloadDocument(doc).then((failed) => failed && announceSaved(failed))}
        />
      );
    case "decline":
      return (
        <ReasonDialog
          move={moves(candidate).decline}
          candidate={candidate}
          tell={{ canSend: data.canSend, email: data.email, templates: data.templates }}
          defaultChoice="batch"
          onClose={onClose}
        />
      );
    case "remove":
      return <ArchiveDialog open onClose={onClose} applicationId={person.id} name={data.name} applicationCount={data.applicationCount} onArchived={onArchived} />;
  }
}

/** Move to stage: the stage list, then the same reason or hire dialog as the candidate page. */
function MoveFlow({ roleId, person, stages, onClose }: { roleId: string; person: RowPerson; stages: StageOption[]; onClose: () => void }) {
  const [move, setMove] = useState<Move | null>(null);
  const [hiring, setHiring] = useState(false);
  const [declining, setDeclining] = useState(false);
  const candidate = candidateOf(person);
  if (declining) return <Fetched roleId={roleId} person={person} dialog="decline" onClose={onClose} onArchived={onClose} />;
  if (hiring) return <HiredDialog open candidate={candidate} onClose={onClose} />;
  if (move) return <ReasonDialog move={move} candidate={candidate} onClose={onClose} />;
  return (
    <MoveToDialog
      name={person.name}
      stages={stages}
      currentStageId={person.stageId}
      onStage={(to) => setMove(stageMove(candidate, stages, person.stageId, to))}
      onDecline={() => setDeclining(true)}
      onWithdrew={() => setMove(moves(candidate).withdrew)}
      onHire={() => setHiring(true)}
      onClose={onClose}
    />
  );
}
