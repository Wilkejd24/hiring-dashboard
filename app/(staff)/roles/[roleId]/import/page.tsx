import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { openImport, type ImportPage } from "@/data/access/import";
import { ROLE_NOT_FOUND } from "@/data/access/roles";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { NotAvailable } from "../role-header";
import { ImportWizard } from "./import-wizard";

export const dynamic = "force-dynamic";

/**
 * Import (E02-UX-79..88): bring hires already under way into this role from
 * a CSV export and, optionally, the Drive folder downloaded as a ZIP. Hiring
 * managers and admins only (`candidate.import`); an interviewer's visit is
 * refused and recorded.
 */
export default async function ImportCandidatesPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const staff = await requireStaffSession();
  let role: ImportPage | null;
  try {
    role = await openImport(actorFromSession(staff), roleId);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!role) return <NotAvailable message={ROLE_NOT_FOUND} />;

  return (
    <section className="flex flex-col gap-4">
      <p className="eyebrow">
        <Link href="/roles" className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
          Roles
        </Link>{" "}
        ›{" "}
        <Link href={`/roles/${role.id}`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
          {role.title}
        </Link>
      </p>
      <h1 className="text-3xl">Import candidates</h1>
      {role.status === "draft" ? (
        <p className="rounded-(--radius-lg) border border-border bg-surface px-5 py-6 text-sm shadow-card" data-testid="import-draft-notice">
          Open the role to import candidates.{" "}
          <Link href={`/roles/${role.id}/setup`} className="font-semibold text-accent no-underline hover:underline hover:decoration-2 hover:underline-offset-4">
            Go to Setup
          </Link>
        </p>
      ) : (
        <ImportWizard role={{ id: role.id, title: role.title, status: role.status, stages: role.stages.map((s) => ({ id: s.id, name: s.name })) }} />
      )}
    </section>
  );
}
