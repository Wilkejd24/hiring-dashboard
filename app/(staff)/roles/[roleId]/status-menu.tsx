"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import type { RoleStatus } from "@/data/hiring/model";
import { changeRoleStatusAction } from "../role-actions";
import type { FormState } from "../../../../data/access/hiring-action-guard";
import { DeleteDraftDialog } from "../delete-draft";
import type { StageList } from "./use-stage-changes";
import { Ellipsis } from "@/components/icons/icons";
import { iconButton, menu, menuItem } from "@/components/controls/styles";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { StatusDialog, type Item } from "@/components/candidate/status-dialog";

const EditStagesDialog = dynamic(() => import("./edit-stages-dialog").then((m) => m.EditStagesDialog));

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
