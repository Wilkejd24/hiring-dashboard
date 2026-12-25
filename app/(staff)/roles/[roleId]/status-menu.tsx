"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import type { RoleStatus } from "@/src/hiring/model";
import { changeRoleStatusAction, type FormState } from "../actions";
import { DeleteDraftDialog } from "../delete-draft";
import type { StageList } from "./stage-tools";
import { Ellipsis } from "@/app/ui/icons";
import { iconButton, menu, menuItem } from "@/app/ui/styles";
import { announceSaved, Dialog, ErrorBox, FieldError, inputClass, primaryButton, submitKeepingText, textButton, useUnsavedGuard, useFormChanged } from "../ui";

const EditStagesDialog = dynamic(() => import("./stage-tools").then((m) => m.EditStagesDialog));

export type Item =
  | { kind: "now"; label: string; to: RoleStatus }
  | { kind: "open" | "closeOut" | "reopenClosed"; label: string; to: RoleStatus };

/** E02-UX-07: only the changes the role status diagram allows from here. Filled has no menu. */
const MENU: Record<RoleStatus, Item[]> = {
  draft: [{ kind: "open", label: "Open role…", to: "open" }],
  open: [
    { kind: "now", label: "Put on hold", to: "on_hold" },
    { kind: "closeOut", label: "Mark filled…", to: "filled" },
    { kind: "closeOut", label: "Close role…", to: "closed" },
  ],
  on_hold: [
    { kind: "now", label: "Reopen", to: "open" },
    { kind: "closeOut", label: "Close role…", to: "closed" },
  ],
  closed: [{ kind: "reopenClosed", label: "Reopen…", to: "open" }],
  filled: [],
};

/** One link of the role menu (E07-REQ-83). */
/** `wideOnly`: below 760px the phone items already have it, at the top. */
export type RoleMenuLink = { href: string; label: string; wideOnly?: boolean };

/**
 * The role header's ⋯ menu (E07-REQ-83): the status changes the diagram allows
 * from here (hiring managers only), then links to Setup, Import, Share with
 * committee, Send decision messages and View public page, each only when it applies.
 * Story 17.4: "Edit stages", for the hiring manager.
 */
export function RoleStatusMenu({
  roleId,
  title,
  status,
  openCount,
  canChangeStatus = true,
  links = [],
  phoneItems = null,
  stages,
}: {
  roleId: string;
  title: string;
  status: RoleStatus;
  /** Open applications a close-out would decline (E02-UX-16). */
  openCount: number;
  canChangeStatus?: boolean;
  links?: RoleMenuLink[];
  /** Actions that have their own buttons from 760px and move into this menu below it. */
  phoneItems?: React.ReactNode;
  /** Given when the user may change the role's stages here. */
  stages?: StageList;
}) {
  const [editingStages, setEditingStages] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<Item | null>(null);
  const [deleting, setDeleting] = useState(false);
  const router = useRouter();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [state, formAction, pending] = useActionState<FormState, FormData>(async (previous, formData) => {
    const result = await changeRoleStatusAction(previous, formData);
    if (result?.ok) setMenuOpen(false);
    return result;
  }, null);

  // Closes on Esc or an outside click (Component patterns: Menu).
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        button.current?.focus();
      }
    };
    const onClick = (e: MouseEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [menuOpen]);

  const items = canChangeStatus ? MENU[status] : [];
  const onlyPhone = items.length === 0 && links.length === 0 && !stages;
  if (onlyPhone && !phoneItems) return null;
  const menuError = state && !state.ok ? state.error.message : null;

  return (
    <div ref={wrapper} className={`relative flex flex-col items-end gap-2 ${onlyPhone ? "min-[760px]:hidden" : ""}`}>
      <button
        ref={button}
        type="button"
        className={iconButton()}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !menuOpen) {
            e.preventDefault();
            setMenuOpen(true);
          }
        }}
      >
        <Ellipsis size={18} />
        <span className="sr-only">Role menu</span>
      </button>
      {menuOpen ? (
        <div
          role="menu"
          aria-label="Role menu"
          className={`absolute top-10 right-0 z-30 min-w-56 max-[759px]:top-12 max-[759px]:max-h-[60vh] max-[759px]:overflow-y-auto ${menu}`}
          onKeyDown={(e) => {
            // Skip the phone-only items where they are not shown.
            const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[role=menuitem]")).filter((el) => el.getClientRects().length > 0);
            const i = all.indexOf(document.activeElement as HTMLElement);
            if (e.key === "ArrowDown") {
              e.preventDefault();
              all[(i + 1) % all.length]?.focus();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              all[(i - 1 + all.length) % all.length]?.focus();
            }
          }}
        >
          {phoneItems ? (
            <div className="min-[760px]:hidden">
              {phoneItems}
              {onlyPhone ? null : <hr className="my-1 border-divider" />}
            </div>
          ) : null}
          {items.map((item) =>
            item.kind === "now" ? (
              <form key={item.label} action={formAction}>
                <input type="hidden" name="roleId" value={roleId} />
                <input type="hidden" name="to" value={item.to} />
                <button type="submit" role="menuitem" disabled={pending} className={`${menuItem} disabled:cursor-default`}>
                  {item.label}
                </button>
              </form>
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={menuItem}
                onClick={() => {
                  setMenuOpen(false);
                  setDialog(item);
                }}
              >
                {item.label}
              </button>
            ),
          )}
          {stages ? (
            <button
              type="button"
              role="menuitem"
              className={menuItem}
              onClick={() => {
                setMenuOpen(false);
                setEditingStages(true);
              }}
            >
              Edit stages
            </button>
          ) : null}
          {(items.length > 0 || stages) && links.length > 0 ? <hr className="my-1 border-divider" /> : null}
          {links.map((l) => (
            <a key={l.href} href={l.href} role="menuitem" className={l.wideOnly ? `${menuItem} max-[759px]:hidden` : menuItem}>
              {l.label}
            </a>
          ))}
          {canChangeStatus && status === "draft" ? (
            <>
              <hr className="my-1 border-divider" />
              <button
                type="button"
                role="menuitem"
                className={`${menuItem} text-danger-text`}
                onClick={() => {
                  setMenuOpen(false);
                  setDeleting(true);
                }}
              >
                Delete draft…
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {menuError ? <ErrorBox>{menuError}</ErrorBox> : null}

      {status === "draft" ? (
        <DeleteDraftDialog
          roleId={roleId}
          title={title}
          open={deleting}
          onClose={() => {
            setDeleting(false);
            button.current?.focus();
          }}
          onDeleted={() => router.replace("/roles?deleted=draft")}
        />
      ) : null}

      {editingStages && stages ? (
        <EditStagesDialog
          list={stages}
          onClose={() => {
            setEditingStages(false);
            button.current?.focus();
          }}
        />
      ) : null}

      <StatusDialog
        key={dialog?.label ?? "none"}
        item={dialog}
        roleId={roleId}
        title={title}
        openCount={openCount}
        onDone={() => {
          if (dialog?.kind === "open") announceSaved("Role opened.", { href: `/roles/${roleId}/boards`, label: "Post it to job boards" });
          setDialog(null);
        }}
        onClose={() => {
          setDialog(null);
          button.current?.focus();
        }}
      />
    </div>
  );
}

/** The role status dialogs, also opened by the Hired dialog's "Close this role" (E08-REQ-04, AD-E8-8). */
export function StatusDialog({
  item,
  roleId,
  title,
  openCount,
  onDone,
  onClose,
}: {
  item: Item | null;
  roleId: string;
  title: string;
  openCount: number;
  onDone: () => void;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(async (previous, formData) => {
    const result = await changeRoleStatusAction(previous, formData);
    if (result?.ok) onDone();
    return result;
  }, null);
  const fields = state && !state.ok ? (state.error.fields ?? {}) : {};
  const { ref: form, changed, onChange } = useFormChanged();
  useUnsavedGuard(item !== null && changed && !pending, "Discard your unsaved changes?");
  // A reason asked for while this page showed no open applications (one was added meanwhile): say so and reload.
  const staleCount = openCount === 0 && Boolean(fields.declineReason);
  const formError =
    state && !state.ok && (!state.error.fields || staleCount)
      ? staleCount
        ? "Applications were added since this page loaded. Reload the page and try again."
        : state.error.message
      : null;
  const heading =
    item?.kind === "open"
      ? `Open ${title}?`
      : item?.kind === "reopenClosed"
        ? `Reopen ${title}?`
        : item?.to === "filled"
          ? `Mark ${title} filled`
          : `Close ${title}`;
  const verb = item?.kind === "open" ? "Open role" : item?.kind === "reopenClosed" ? "Reopen" : item?.to === "filled" ? "Mark filled" : "Close role";

  return (
    <Dialog open={item !== null} onClose={onClose} title={heading} testId="status-dialog">
      <form ref={form} onChange={onChange} onSubmit={submitKeepingText(formAction)} noValidate>
        <input type="hidden" name="roleId" value={roleId} />
        <input type="hidden" name="to" value={item?.to ?? ""} />
        {item?.kind === "open" ? (
          <p className="text-base">You can still change stages after it opens.</p>
        ) : null}
        {item?.kind === "reopenClosed" ? (
          <p className="text-base">
            Applications declined at close-out stay Declined. Reopen them one at a time from their profiles.
          </p>
        ) : null}
        {item?.kind === "closeOut" ? (
          <>
            {/* E02-UX-16, 17: how many open applications will be declined, then the one reason. Hired ones are not touched. */}
            <p className="text-base" data-testid="close-out-count">
              {openCount === 0
                ? "No open applications to decline."
                : `${openCount} open ${openCount === 1 ? "application" : "applications"} will be declined with the reason below.`}{" "}
              Hired applications are not affected.
            </p>
            {openCount > 0 ? (
              <>
                <label htmlFor="decline-reason" className="mt-3 mb-1 block text-sm font-semibold">
                  Reason for declining the open applications <span className="font-normal text-text-muted">(required)</span>
                </label>
                <textarea
                  id="decline-reason"
                  name="declineReason"
                  rows={2}
                  maxLength={500}
                  placeholder="Position filled. Thank you for your interest."
                  aria-invalid={fields.declineReason ? true : undefined}
                  aria-describedby={fields.declineReason ? "decline-reason-error" : undefined}
                  className={inputClass}
                />
                <FieldError id="decline-reason-error" message={fields.declineReason} />
              </>
            ) : null}
            <label htmlFor="attachment-count" className="mt-3 mb-1 block text-sm font-semibold">
              How many documents were emailed as attachments during this hire?{" "}
              <span className="font-normal text-text-muted">(required)</span>
            </label>
            <input
              id="attachment-count"
              name="attachmentCount"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              aria-invalid={fields.attachmentCount ? true : undefined}
              aria-describedby={fields.attachmentCount ? "attachment-count-error" : "attachment-count-hint"}
              className={`${inputClass} w-32`}
            />
            <p id="attachment-count-hint" className="mt-1 text-sm text-text-muted">
              Count resumes, letters and other files sent by email instead of through the dashboard. Enter 0 if none.
            </p>
            <FieldError id="attachment-count-error" message={fields.attachmentCount} />
            <p className="mt-3 text-sm text-text-muted">A filled role can&apos;t reopen. A closed role can.</p>
          </>
        ) : null}
        {formError ? (
          <div className="mt-3">
            <ErrorBox>{formError}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending}>
            {pending ? `${verb}…` : verb}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
