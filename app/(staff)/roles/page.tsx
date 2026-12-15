import Link from "next/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { listNotesToWrite } from "@/src/access/needs-you";
import { listRoles, type RoleListItem } from "@/src/access/roles";
import type { NoteToWrite } from "@/src/hiring/needs-you";
import { NO_CONTACT_DAYS } from "@/src/comms/model";
import type { RoleStatus } from "@/src/hiring/model";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { formatDay } from "../format";
import { Refused } from "../refused";
import { FlagBadges, NO_CONTACT_CHIP, NOT_OPENED_CHIP, RoleStatusBadge } from "./badges";
import { NewRoleButton } from "./new-role-dialog";

export const dynamic = "force-dynamic";

const GROUPS: { label: string; statuses: RoleStatus[] }[] = [
  { label: "Open", statuses: ["open"] },
  { label: "On hold", statuses: ["on_hold"] },
  { label: "Draft", statuses: ["draft"] },
];

/** The Roles list (E02-UX-01..05): roles grouped by status. Served at /roles and, for now, at / (Epic 7 story 1). */
export default async function RolesHomePage() {
  const staff = await requireStaffSession();
  let roles: RoleListItem[];
  try {
    roles = await listRoles(actorFromSession(staff));
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const manages = can(staff.appRole, "role.manage");
  // Story 7.18 (E07-REQ-92): an interviewer's own to-do list sits above the roles.
  let notes: NoteToWrite[] = [];
  if (!can(staff.appRole, "candidate.manage") && can(staff.appRole, "note.write_own")) {
    try {
      notes = await listNotesToWrite(actorFromSession(staff));
    } catch (error) {
      if (isAccessRefused(error)) return <Refused />;
      throw error;
    }
  }
  const ended = roles.filter((r) => r.status === "filled" || r.status === "closed");

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl">Roles</h1>
        </div>
        {manages && roles.length > 0 ? <NewRoleButton /> : null}
      </div>

      {notes.length > 0 ? (
        <div className="rounded-md border border-alabaster bg-white" data-testid="notes-to-write">
          <h2 className="border-b border-alabaster px-4 py-3 text-lg">Notes to write</h2>
          <ul>
            {notes.map((n) => (
              <li key={n.applicationId} className="border-b border-alabaster last:border-b-0" data-testid="note-to-write">
                <Link
                  href={`/roles/${n.roleId}/applications/${n.applicationId}?open=note`}
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 px-4 py-2 no-underline hover:bg-alabaster"
                >
                  <span className="font-bold text-espresso">{n.name}</span>
                  <span className="text-sm text-[#6d6a66]">
                    {n.roleTitle} · {n.stageName}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {roles.length === 0 ? (
        <div
          className="rounded-lg border border-alabaster bg-white px-5 py-10 text-center"
          style={{ backgroundImage: CROSS_PATTERN }}
          data-testid="roles-empty"
        >
          <h2 className="text-xl">No roles yet</h2>
          <p className="mt-1 text-sm text-[#6d6a66]">
            {manages ? "Create a role to start adding candidates." : "The hiring manager creates roles. You'll see them here."}
          </p>
          {manages ? (
            <div className="mt-4 flex justify-center">
              <NewRoleButton />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {GROUPS.map((group) => {
            const rows = roles.filter((r) => group.statuses.includes(r.status));
            if (rows.length === 0) return null;
            return (
              <div key={group.label}>
                <h4 className="mb-2">
                  {group.label} · {rows.length}
                </h4>
                <RoleTable rows={rows} />
              </div>
            );
          })}
          {ended.length > 0 ? (
            <details>
              <summary className="eyebrow cursor-pointer underline-offset-4 hover:underline hover:decoration-2">Filled and closed · {ended.length}</summary>
              <div className="mt-2">
                <RoleTable rows={ended} />
              </div>
            </details>
          ) : null}
        </div>
      )}
    </section>
  );
}

const CROSS_PATTERN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28'%3E%3Cpath d='M14 10v8M10 14h8' stroke='%23BF6F42' stroke-opacity='.25' stroke-width='1.5'/%3E%3C/svg%3E\")";

function RoleTable({ rows }: { rows: RoleListItem[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-alabaster bg-white">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b-2 border-alabaster">
            {["Role", "Flags", "Candidates", "Opened"].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-3 py-2.5 text-[13px] font-semibold text-espresso ${i === 3 ? "hidden sm:table-cell" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-alabaster last:border-b-0" data-testid="role-row">
              <td className="px-3 py-3">
                <Link
                  href={r.status === "draft" ? `/roles/${r.id}/setup` : `/roles/${r.id}`}
                  className="font-bold text-espresso underline-offset-4 hover:underline"
                >
                  {r.title}
                </Link>
                {r.status === "filled" || r.status === "closed" ? (
                  <span className="ml-2">
                    <RoleStatusBadge status={r.status} />
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-3">
                <span className="flex flex-wrap gap-1">
                  <FlagBadges ministerial={r.ministerial} worksWithMinors={r.worksWithMinors} />
                </span>
              </td>
              <td className="px-3 py-3 tabular-nums" data-testid="role-row-count">
                {r.status === "draft" ? (
                  <span className="font-sans text-[#6d6a66]">Open the role to add candidates</span>
                ) : r.status === "filled" || r.status === "closed" ? (
                  `Emailed attachments: ${r.attachmentCount ?? 0}`
                ) : (
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>{r.activeCount} active</span>
                    {r.notOpenedCount > 0 ? (
                      <span className={NOT_OPENED_CHIP} data-testid="role-not-opened-count">
                        {r.notOpenedCount} not opened
                      </span>
                    ) : null}
                    {r.noContactCount > 0 ? (
                      <span className={NO_CONTACT_CHIP} data-testid="role-no-contact-count">
                        <span aria-hidden="true">⚠ </span>
                        {r.noContactCount} with no reply in {NO_CONTACT_DAYS}+ days
                      </span>
                    ) : null}
                  </span>
                )}
              </td>
              <td className="hidden px-3 py-3 tabular-nums sm:table-cell">{r.openedAt ? formatDay(r.openedAt) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
