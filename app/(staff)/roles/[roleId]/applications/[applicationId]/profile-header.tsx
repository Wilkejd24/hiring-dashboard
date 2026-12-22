"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { TemplateOption } from "@/src/access/messages";

import { defaultDecisionTemplate, type SendableMessageKind } from "@/src/comms/model";
import type { Stage } from "@/src/hiring/setup-definition";
import { Dialog, primaryButton, secondaryButton, textButton } from "../../../ui";
import { ArchiveDialog, DeleteDialog } from "./archive-controls";
import { ChangeStartDateDialog } from "./change-start-date-dialog";
import { EditDetailsDialog } from "./edit-details-dialog";
import { HiredDialog } from "./hired-dialog";
import { DECISION_EVENT, SendMessageDialog, STAGE_MOVE_EVENT, type DecisionAnnounced, type StageMoveAnnounced } from "./messages-card";
import { AddToRoleDialog } from "../../../../keep-in-mind/add-to-role-dialog";
import { KeepDialog } from "../../../../keep-in-mind/keep-dialog";
import { MoreMenu, PanelDialog, type MoreItem } from "./more-menu";
import { MoveMenu, ReopenButton, type Candidate } from "./move-menu";
import { NoteDialog } from "./note-dialog";
import type { Mentionable } from "@/src/hiring/mention-text";
import { ScheduleInterviewDialog } from "./schedule-interview-dialog";
import { onOpenProfileDialog } from "./profile-dialogs";
import { useShowAllSections } from "./show-all-sections";

export type ProfileActionsProps = {
  applicationId: string;
  roleId: string;
  personId: string;
  name: string;
  candidate: Candidate;
  applicationCount: number;
  /** What this user may do on this application (archived applications hide every write). */
  can: {
    move: boolean;
    reopen: boolean;
    message: boolean;
    note: boolean;
    edit: boolean;
    records: boolean;
    links: boolean;
    archive: boolean;
    delete: boolean;
    /** Story 8.1 (E08-REQ-07): change a Hired application's start date. */
    startDate: boolean;
    /** Epic 14 (E14-REQ-10): Schedule interview, for an open, unarchived application. */
    interview: boolean;
    /** Story 16.8: Add to another role, and Keep in mind. */
    reuse: boolean;
  };
  /** Story 16.8: the person's keep-in-mind mark, or null. */
  kept: { note: string | null } | null;
  /** Who "@" offers in the note dialog. */
  mentionable: Mentionable[];
  /** Story 8.1: a Hired application's start date (`YYYY-MM-DD`), or null (a hire from before start dates were asked for). */
  startDate: string | null;
  email: string | null;
  templates: TemplateOption[];
  /** A Sent decision message or a logged decision already tells the candidate (no prompt after a decline). */
  told: boolean;
  stages: Stage[];
  currentStageId: string;
  setupVersion: number;
  currentSetupVersion: number;
  details: { applicationId: string; name: string; email: string; phone: string; source: string };
  /** The "Setup version N · added <date>" line, kept in the More menu. */
  versionLine: string;
  recordsPanel: ReactNode | null;
  linksPanel: ReactNode | null;
  otherPanel: ReactNode | null;
  /** E07-REQ-17: the dialog the address asks to open on load (already checked against permissions on the server). */
  initialOpen: "message" | "note" | "move" | "edit" | null;
};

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
  // E05-REQ-45: the outcome's template, or none (the message opens empty).
  const [prompt, setPrompt] = useState<{ template: TemplateOption | null } | null>(null);
  // Story 9.6 (E09-REQ-24): after a move to a stage with a suggested template, "Send {template name}?".
  const [suggest, setSuggest] = useState<TemplateOption | null>(null);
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
        }
      }),
    [],
  );

  // E05-REQ-38: after a decline or a hire the profile offers a decision message (the Move dialog announces it).
  useEffect(() => {
    const onDecision = (e: Event) => {
      const { applicationId, outcome } = (e as CustomEvent<DecisionAnnounced>).detail;
      const now = latest.current;
      if (applicationId !== now.applicationId || !now.can.message || !now.email || now.told) return;
      setPrompt({ template: defaultDecisionTemplate(now.templates, outcome) });
    };
    window.addEventListener(DECISION_EVENT, onDecision);
    return () => window.removeEventListener(DECISION_EVENT, onDecision);
  }, []);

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
  }, []);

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
            setupVersion={p.setupVersion}
            currentSetupVersion={p.currentSetupVersion}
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
            {p.versionLine}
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
        />
      ) : null}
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
      <PanelDialog open={panel === "records"} onClose={() => {
          setPanel(null);
          backToMore();
        }} title="Records and legal hold" testId="records-dialog">
        {p.recordsPanel}
      </PanelDialog>
      <PanelDialog open={panel === "links"} onClose={() => {
          setPanel(null);
          backToMore();
        }} title="Committee links" testId="links-dialog">
        {p.linksPanel}
      </PanelDialog>
      <PanelDialog open={panel === "other"} onClose={() => {
          setPanel(null);
          backToMore();
        }} title="Other applications" testId="other-applications">
        {p.otherPanel}
      </PanelDialog>
      {p.can.archive ? (
        <ArchiveDialog open={archive} onClose={() => {
          setArchive(false);
          backToMore();
        }} applicationId={p.applicationId} name={p.name} applicationCount={p.applicationCount} />
      ) : null}
      {p.can.delete ? (
        <DeleteDialog
          open={remove}
          onClose={() => {
            setRemove(false);
            backToMore();
          }}
          applicationId={p.applicationId}
          roleId={p.roleId}
          name={p.name}
          applicationCount={p.applicationCount}
        />
      ) : null}
    </>
  );
}
