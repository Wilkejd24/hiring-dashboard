"use client";

// The buttons, ⋯ More menu and dialogs in the profile's header.

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { defaultDecisionTemplate, type SendableMessageKind } from "@/data/comms/model";
import { secondaryButton } from "@/components/controls/styles";
import { ChangeStartDateDialog } from "@/components/candidate/change-start-date-dialog";
import { EditDetailsDialog } from "./edit-details-dialog";
import { HiredDialog } from "@/components/candidate/hired-dialog";
import { SendMessageDialog } from "@/components/messages/send-message-dialog";
import { AddToRoleDialog } from "@/components/keep-in-mind/add-to-role-dialog";
import { KeepDialog } from "@/components/keep-in-mind/keep-dialog";
import { MoreMenu, type MoreItem } from "@/components/controls/more-menu";
import { MoveMenu } from "./move-menu";
import { ReopenButton } from "./reopen-button";
import { NoteDialog } from "@/components/candidate/note-dialog";
import { ScheduleInterviewDialog } from "@/components/interviews/schedule-interview-dialog";
import { onOpenProfileDialog } from "@/components/candidate/profile-dialogs";
import { useShowAllSections } from "./show-all-sections";
import { MessagePromptDialogs, useMessagePrompts } from "./message-prompts";
import type { ProfileActionsProps } from "./profile-actions-props";
import { ProfileRecordDialogs } from "./profile-record-dialogs";

/**
 * Story 8 (E07-REQ-10..18): Move ▾ (or Reopen…), Message and Note, then the
 * ⋯ More menu. Below 760px the three actions sit in a bar fixed to the bottom
 * (44px tall); ⋯ More stays in the header. Every dialog lives here.
 */
export function ProfileActions(p: ProfileActionsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [message, setMessage] = useState(p.initialOpen === "message" && p.can.message && Boolean(p.email));
  const [startWith, setStartWith] = useState<{ templateId: string | null; kind: SendableMessageKind } | null>(null);
  const [note, setNote] = useState(p.initialOpen === "note" && p.can.note);
  const [edit, setEdit] = useState(p.initialOpen === "edit" && p.can.edit);
  const [panel, setPanel] = useState<"records" | "links" | "other" | null>(null);
  const [archive, setArchive] = useState(false);
  // A decline that is still saving and sending keeps the Move dialog mounted after the application ends.
  const [moveFlow, setMoveFlow] = useState(false);
  const [remove, setRemove] = useState(false);
  // Story 8.1: the Hired dialog stays mounted while it saves and while the role's close-out is open, though the application is no longer movable.
  const [hire, setHire] = useState<{ reason: string } | null>(null);
  const [startDateOpen, setStartDateOpen] = useState(false);
  const [interviewOpen, setInterviewOpen] = useState(false);
  const [addToRole, setAddToRole] = useState(false);
  const [keep, setKeep] = useState(false);
  const interviewButton = useRef<HTMLButtonElement>(null);
  const messageButton = useRef<HTMLButtonElement>(null);
  const noteButton = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const backToMore = () => moreButton.current?.focus();

  // E07-REQ-17: drop ?open= and ?edit= once the dialog is up, so reload does not reopen it.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("open") || params.has("edit")) {
      params.delete("open");
      params.delete("edit");
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [pathname, router]);

  // The Notes card's Add note and the Details card's Edit ask for a dialog by name.
  const latest = useRef(p);
  useEffect(() => {
    latest.current = p;
  });
  useEffect(
    () =>
      onOpenProfileDialog((which, reason) => {
        const now = latest.current;
        if (which === "hire" && now.can.move) setHire({ reason: reason ?? "" });
        else if (which === "start-date" && now.can.startDate) setStartDateOpen(true);
        else if (which === "schedule-interview" && now.can.interview) setInterviewOpen(true);
        else if (which === "note" && now.can.note) setNote(true);
        else if (which === "edit" && now.can.edit) setEdit(true);
        else if (which === "message" && now.can.message && now.email) {
          setStartWith(null);
          setMessage(true);
        } else if (which === "message-after-all" && now.can.message && now.email) {
          setStartWith({ templateId: defaultDecisionTemplate(now.templates, "declined")?.id ?? null, kind: "decision" });
          setMessage(true);
        }
      }),
    [],
  );

  // E05-REQ-38 and story 9.6: the offers to send a message.
  const prompts = useMessagePrompts(latest);

  const [showAll, setShowAll] = useShowAllSections();
  const hasEmail = Boolean(p.email);
  const items: MoreItem[] = [];
  // E14-REQ-10: on a laptop the header button opens it; the menu carries it on a phone (it is listed on both).
  if (p.can.interview) items.push({ kind: "action", id: "schedule-interview", label: "Schedule interview", onSelect: () => setInterviewOpen(true), testId: "more-schedule-interview" });
  if (p.can.edit) items.push({ kind: "action", id: "edit", label: "Edit details", onSelect: () => setEdit(true), testId: "more-edit" });
  if (p.can.reuse) {
    items.push({ kind: "action", id: "add-to-role", label: "Add to another role…", onSelect: () => setAddToRole(true), testId: "more-add-to-role" });
    items.push({ kind: "action", id: "keep", label: p.kept ? "Keep-in-mind note…" : "Keep in mind…", onSelect: () => setKeep(true), testId: "more-keep" });
  }
  if (p.can.startDate) {
    items.push({ kind: "action", id: "start-date", label: p.startDate ? "Change start date…" : "Set start date…", onSelect: () => setStartDateOpen(true), testId: "more-start-date" });
  }
  if (p.can.records) {
    items.push({ kind: "action", id: "records", label: "Records and legal hold", onSelect: () => setPanel("records"), testId: "more-records" });
    items.push({ kind: "link", id: "zip", label: "Download record (ZIP)", href: `/records/export/candidates/${p.personId}`, testId: "export-candidate" });
  }
  if (p.linksPanel) items.push({ kind: "action", id: "links", label: "Committee links", onSelect: () => setPanel("links"), testId: "more-links" });
  if (p.otherPanel) items.push({ kind: "action", id: "other", label: "Other applications", onSelect: () => setPanel("other"), testId: "more-other" });
  items.push({ kind: "toggle", id: "show-all", label: "Show all sections", checked: showAll, onSelect: () => setShowAll(!showAll), testId: "more-show-all" });
  const danger: MoreItem[] = [];
  if (p.can.archive) danger.push({ kind: "action", id: "archive", label: "Archive…", onSelect: () => setArchive(true), testId: "archive-candidate" });
  if (p.can.delete) danger.push({ kind: "action", id: "delete", label: "Delete permanently…", onSelect: () => setRemove(true), testId: "delete-candidate" });

  const hasActions = p.can.move || p.can.reopen || (p.can.message && hasEmail) || p.can.note;
  const bar = "max-[759px]:flex-1";
  return (
    <>
      <div
        className={`${hasActions ? "" : "max-[759px]:hidden "}fixed inset-x-0 max-[759px]:bottom-[var(--tabbar-h)] z-20 flex items-start gap-2 border-t border-border bg-surface px-4 py-2 min-[760px]:static min-[760px]:z-auto min-[760px]:border-0 min-[760px]:bg-transparent min-[760px]:p-0`}
        data-testid="profile-actions"
      >
        {p.can.move || moveFlow ? (
          <MoveMenu
            visible={p.can.move}
            onFlow={setMoveFlow}
            candidate={p.candidate}
            stages={p.stages}
            currentStageId={p.currentStageId}
            defaultOpen={p.initialOpen === "move"}
            tell={{ canSend: p.can.message, email: p.email, templates: p.templates }}
          />
        ) : null}
        {p.can.reopen ? <ReopenButton candidate={p.candidate} /> : null}
        {p.can.message && hasEmail ? (
          <button
            ref={messageButton}
            type="button"
            className={`${secondaryButton} ${bar}`}
            onClick={() => {
              setStartWith(null);
              setMessage(true);
            }}
            data-testid="action-message"
          >
            Message
          </button>
        ) : null}
        {p.can.note ? (
          <button ref={noteButton} type="button" className={`${secondaryButton} ${bar}`} onClick={() => setNote(true)} data-testid="action-note">
            Note
          </button>
        ) : null}
      </div>
      {/* Outside the action bar: the bar's buttons are the phone's bottom bar, and this one is laptop-only (the phone has More). */}
      {p.can.interview ? (
        <button ref={interviewButton} type="button" className={`${secondaryButton} max-[759px]:hidden`} onClick={() => setInterviewOpen(true)} data-testid="action-schedule-interview">
          Schedule<span className="sr-only"> interview</span>
        </button>
      ) : null}
      <MoreMenu
        buttonRef={moreButton}
        items={items}
        danger={danger}
        header={
          <p className="m-0 px-3 py-1.5 text-xs font-semibold text-text-muted" data-testid="profile-version">
            {p.addedLine}
          </p>
        }
      />

      {p.can.reuse ? (
        <>
          <AddToRoleDialog
            open={addToRole}
            onClose={() => {
              setAddToRole(false);
              backToMore();
            }}
            applicationId={p.applicationId}
            name={p.name}
          />
          <KeepDialog
            open={keep}
            onClose={() => {
              setKeep(false);
              backToMore();
            }}
            applicationId={p.applicationId}
            personId={p.personId}
            name={p.name}
            kept={p.kept}
          />
        </>
      ) : null}

      {hire ? (
        <HiredDialog
          open
          candidate={p.candidate}
          initialReason={hire.reason}
          onClose={() => {
            setHire(null);
            moreButton.current?.focus();
          }}
        />
      ) : null}
      {p.can.startDate ? (
        <ChangeStartDateDialog
          key={startDateOpen ? "open" : "closed"}
          open={startDateOpen}
          onClose={() => {
            setStartDateOpen(false);
            backToMore();
          }}
          applicationId={p.applicationId}
          current={p.startDate ?? ""}
        />
      ) : null}
      {p.can.interview ? (
        <ScheduleInterviewDialog
          open={interviewOpen}
          onClose={() => {
            setInterviewOpen(false);
            (interviewButton.current ?? moreButton.current)?.focus();
          }}
          applicationId={p.applicationId}
          stageName={p.candidate.stageText}
          candidateName={p.name}
          hasEmail={hasEmail}
        />
      ) : null}
      {p.can.note ? <NoteDialog open={note} onClose={() => { setNote(false); noteButton.current?.focus(); }} applicationId={p.applicationId} people={p.mentionable} /> : null}
      {p.can.message && p.email ? (
        <SendMessageDialog
          key={message ? `open:${startWith ? `${startWith.kind}:${startWith.templateId ?? ""}` : ""}` : "closed"}
          open={message}
          onClose={() => {
            setMessage(false);
            messageButton.current?.focus();
          }}
          applicationId={p.applicationId}
          templates={p.templates}
          email={p.email}
          initialTemplateId={startWith?.templateId ?? null}
          initialKind={startWith?.kind ?? "update"}
          afterAll={p.noMessage}
        />
      ) : null}
      {p.can.message && p.email ? <MessagePromptDialogs p={p} {...prompts} setStartWith={setStartWith} setMessage={setMessage} /> : null}
      {p.can.edit ? (
        <EditDetailsDialog
          details={p.details}
          open={edit}
          onClose={() => {
            setEdit(false);
            backToMore();
          }}
        />
      ) : null}
      <ProfileRecordDialogs p={p} panel={panel} setPanel={setPanel} archive={archive} setArchive={setArchive} remove={remove} setRemove={setRemove} backToMore={backToMore} />
    </>
  );
}
