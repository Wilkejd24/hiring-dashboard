"use client";

import { useState, type ReactNode } from "react";
import Link from "@/components/controls/link";
import { useRouter } from "next/navigation";
import type { RoleStatus } from "@/data/hiring/model";
import { link as linkClass, primaryButton } from "@/components/controls/styles";
import { changeRoleStatusAction } from "../../role-actions";
import { RoleStatusBadge } from "@/components/candidate/badges";
import { announceSaved } from "@/components/display/saved-message";
import { ErrorBox } from "@/components/forms/form-messages";
import { stepHref } from "./setup-model";

export type StepSummary = { n: number; name: string; summary: string; done: boolean; required: boolean; missing: string };

/**
 * E07-REQ-125, 126: the summary of steps 1–4 with an Edit link each, the status
 * line, and Open the role (through `changeRoleStatusAction`) while the role is
 * a Draft. A required step that is not done is named, with a link, and the role
 * stays Draft.
 */
export function ReviewStep({
  roleId,
  status,
  openedOn,
  steps,
  canOpen,
  children,
}: {
  roleId: string;
  status: RoleStatus;
  /** "Opened 3 Jan" text, or null while the role has not been opened. */
  openedOn: string | null;
  steps: StepSummary[];
  canOpen: boolean;
  /** The role's legal hold card, for admins. */
  children?: ReactNode;
}) {
  const router = useRouter();
  const [blocked, setBlocked] = useState<StepSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function open() {
    setError(null);
    const missing = steps.filter((s) => s.required && !s.done);
    setBlocked(missing);
    if (missing.length > 0) return;
    setPending(true);
    try {
      const formData = new FormData();
      formData.set("roleId", roleId);
      formData.set("to", "open");
      const result = await changeRoleStatusAction(null, formData);
      if (result?.ok) {
        announceSaved("Role opened.");
        router.refresh();
      } else if (result && !result.ok) {
        setError(result.error.message);
      }
    } catch {
      setError("Couldn't open the role. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div data-testid="review-step">
      <ul className="flex flex-col divide-y divide-divider rounded-(--radius-lg) border border-border" data-testid="review-summary">
        {steps.map((s) => (
          <li key={s.n} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3">
            <div className="min-w-0">
              <p className="m-0 text-sm font-semibold">
                {s.n} · {s.name}
              </p>
              <p className="m-0 break-words text-sm text-text-muted">{s.summary}</p>
            </div>
            <Link href={stepHref(roleId, s.n)} className="inline-flex min-h-11 items-center text-sm font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4" aria-label={`Edit ${s.name}`}>
              Edit
            </Link>
          </li>
        ))}
      </ul>

      <p className="mt-4 flex flex-wrap items-center gap-2 text-base" data-testid="review-status">
        <RoleStatusBadge status={status} />
        {openedOn ? (
          <span className="text-sm text-text-muted">Opened {openedOn}</span>
        ) : (
          <span className="text-sm text-text-muted">This role is a Draft. Stages can still be changed after it opens.</span>
        )}
      </p>
      {status === "open" && canOpen ? (
        <p className="mt-1">
          <Link href={`/roles/${roleId}/boards`} className={`${linkClass} inline-flex min-h-11 items-center text-sm`} data-testid="review-post-to-boards">
            Post it to job boards
          </Link>
        </p>
      ) : null}

      {blocked.length > 0 ? (
        <div className="mt-3" data-testid="open-blocked">
          <ErrorBox>
            {blocked.map((s) => (
              <p key={s.n} className="m-0">
                <b>{s.name} isn&apos;t finished.</b> {s.missing}{" "}
                <Link href={stepHref(roleId, s.n)} className="inline-flex min-h-11 items-center font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
                  Go to {s.name}
                </Link>
              </p>
            ))}
          </ErrorBox>
        </div>
      ) : null}
      {error ? (
        <div className="mt-3">
          <ErrorBox>{error}</ErrorBox>
        </div>
      ) : null}

      {status === "draft" && canOpen ? (
        <div className="mt-4">
          <button type="button" className={primaryButton} disabled={pending} onClick={() => void open()}>
            {pending ? "Opening…" : "Open the role"}
          </button>
        </div>
      ) : null}

      {children ? <div className="mt-6">{children}</div> : null}
    </div>
  );
}
