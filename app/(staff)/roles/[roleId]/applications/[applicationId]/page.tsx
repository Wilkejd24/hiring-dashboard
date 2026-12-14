import Link from "next/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { APPLICATION_NOT_FOUND, getApplication, type ApplicationDetail } from "@/src/access/candidates";
import { listDocuments } from "@/src/access/documents";
import { stageLabelText } from "@/src/hiring/setup-definition";
import { can } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { formatDay, formatMonthYear } from "../../../../format";
import { Refused } from "../../../../refused";
import { OriginBadge, OutcomeBadge, StageName } from "../../../badges";
import { NotAvailable } from "../../role-header";
import { DocumentsCard } from "./documents-card";
import { EditDetailsButton } from "./edit-details-dialog";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * The candidate profile (E02-UX-31..37): one application, with its
 * documents (story 2.2). Notes, rating, history and moves arrive in story 2.3.
 */
export default async function CandidateProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ roleId: string; applicationId: string }>;
  searchParams: Promise<{ notice?: string | string[]; edit?: string | string[]; resume?: string | string[] }>;
}) {
  const { roleId, applicationId } = await params;
  const search = await searchParams;
  const staff = await requireStaffSession();
  let app: ApplicationDetail | null;
  try {
    app = await getApplication(actorFromSession(staff), applicationId, roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!app) return <NotAvailable message={APPLICATION_NOT_FOUND} />;
  const documents = await listDocuments(actorFromSession(staff), app.id);
  const manages = can(staff.appRole, "candidate.manage");
  const first = firstName(app.person.name);
  const details = {
    applicationId: app.id,
    name: app.person.name,
    email: app.person.email ?? "",
    phone: app.person.phone ?? "",
    source: app.source ?? "",
  };

  return (
    <section className="flex flex-col gap-4">
      <p className="eyebrow">
        <Link href="/" className="underline underline-offset-4">
          Roles
        </Link>{" "}
        ›{" "}
        <Link href={`/roles/${app.role.id}`} className="underline underline-offset-4">
          {app.role.title}
        </Link>{" "}
        ›
      </p>

      {one(search.notice) === "duplicate" ? (
        <div role="status" className="rounded-md border border-l-4 border-clay bg-[color-mix(in_srgb,var(--ccc-clay)_12%,white)] px-3 py-2.5 text-sm" data-testid="duplicate-notice">
          {app.person.name} already has an application for {app.role.title}.
          {one(search.resume) === "not_attached" ? " The resume wasn't attached. Upload it below if you still need it." : null}
        </div>
      ) : null}

      {app.person.email ? null : (
        <div
          className="flex flex-wrap items-center gap-x-2 rounded-md border border-l-4 border-wheat border-l-[#a88f5c] bg-[color-mix(in_srgb,var(--ccc-wheat)_30%,white)] px-3 py-2.5 text-sm"
          data-testid="no-email-warning"
        >
          <span>
            <span aria-hidden="true">⚠ </span>
            <b>No email address.</b> {first} can&apos;t get messages from the dashboard, and we can&apos;t check whether {first} already
            applied for another role.
          </span>
          {manages ? (
            <Link href={`/roles/${app.role.id}/applications/${app.id}?edit=details`} className="font-semibold underline underline-offset-4">
              Add email address
            </Link>
          ) : null}
        </div>
      )}

      <div className="rounded-lg border border-alabaster bg-white p-5">
        <h1 className="text-3xl">{app.person.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-base">
          {app.outcome ? (
            <>
              <OutcomeBadge outcome={app.outcome} />
              <span className="text-sm text-[#6d6a66]">at {stageLabelText(app.stage)}</span>
            </>
          ) : (
            <>
              <span className="font-mono text-[11px] uppercase tracking-[0.2em]">Stage</span>
              <b data-testid="profile-stage">
                <StageName stage={app.stage} />
              </b>
            </>
          )}
          <OriginBadge origin={app.origin} />
          <span className="text-sm text-[#6d6a66]" data-testid="profile-version">
            Setup version {app.setupVersion} · added {formatDay(app.createdAt)}
          </span>
        </div>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="details-card">
            <div className="flex items-center justify-between gap-2">
              <h4 className="m-0">Details</h4>
              {manages ? (
                <EditDetailsButton key={one(search.edit) ?? "closed"} details={details} defaultOpen={one(search.edit) === "details"} />
              ) : null}
            </div>
            <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-base">
              <dt className="text-sm text-[#6d6a66]">Email</dt>
              <dd data-testid="details-email">{app.person.email ?? <span className="text-[#6d6a66]">None</span>}</dd>
              <dt className="text-sm text-[#6d6a66]">Phone</dt>
              <dd>{app.person.phone ?? <span className="text-[#6d6a66]">None</span>}</dd>
              <dt className="text-sm text-[#6d6a66]">Source</dt>
              <dd>{app.source ?? <span className="text-[#6d6a66]">None</span>}</dd>
            </dl>
          </div>

          <DocumentsCard
            applicationId={app.id}
            applicantName={app.person.name}
            documents={documents}
            canManage={can(staff.appRole, "document.manage")}
            resumeUploadFailed={one(search.notice) === "upload_failed"}
          />

          {app.otherApplications.length > 0 ? (
            <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="other-applications">
              <h4>Other applications</h4>
              <ul className="mt-2">
                {app.otherApplications.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-alabaster py-2 last:border-b-0">
                    <Link href={`/roles/${o.roleId}/applications/${o.id}`} className="font-semibold text-espresso underline underline-offset-4">
                      {o.roleTitle}
                    </Link>
                    <span className="flex items-center gap-2">
                      {o.outcome ? <OutcomeBadge outcome={o.outcome} /> : <span className="text-sm">{stageLabelText(o.stage)}</span>}
                      <span className="text-sm text-[#6d6a66]">{formatMonthYear(o.createdAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-[#6d6a66]">
                Details and contact info are shared. Notes, documents and history belong to each application.
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
