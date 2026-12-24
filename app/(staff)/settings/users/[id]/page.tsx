import Link from "@/app/ui/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { appRoleLabel } from "@/src/identity/permissions";
import { requireStaffSession } from "@/src/identity/session";
import { getUser, type UserSummary } from "@/src/access/users";
import { lastWelcomeSent } from "@/src/access/welcome";
import { formatDateTime } from "../../../format";
import { Refused } from "../../../refused";
import { StatusBadge } from "../fields";
import { ActiveForm, CommunicationsSwitch, EditUserForm, FinanceSwitch } from "./edit-user-form";
import { BeforeYoureDone } from "./leaving";
import { WelcomeRow } from "./welcome-row";

export const dynamic = "force-dynamic";

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const staff = await requireStaffSession();
  let found: UserSummary | null;
  try {
    found = await getUser(actorFromSession(staff), id);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!found) notFound();
  const u = found;
  const welcomed = u.active ? await lastWelcomeSent(actorFromSession(staff), u.id) : null;

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className="eyebrow">
          <Link href="/settings/users" className="underline underline-offset-4">
            People
          </Link>
        </p>
        <h1>{u.name}</h1>
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 text-base [overflow-wrap:anywhere]">
          <dt className="eyebrow self-center">Email</dt>
          <dd>{u.email}</dd>
          <dt className="eyebrow self-center">App role</dt>
          <dd data-testid="user-role">{appRoleLabel(u.appRole)}</dd>
          <dt className="eyebrow self-center">Status</dt>
          <dd>
            <StatusBadge active={u.active} />
          </dd>
          <dt className="eyebrow self-center">Added</dt>
          <dd>{formatDateTime(u.createdAt)}</dd>
          {u.active ? <WelcomeRow id={u.id} sent={welcomed ? formatDateTime(welcomed) : null} /> : null}
        </dl>
        <ul className="flex flex-wrap gap-4 text-sm font-semibold">
          <li>
            <Link href={`/settings/access-log?record=${u.id}`} className="underline underline-offset-4">
              Changes to this person
            </Link>
          </li>
          <li>
            <Link href={`/settings/access-log?user=${u.id}`} className="underline underline-offset-4">
              Actions by this person
            </Link>
          </li>
        </ul>
      </div>

      {u.active ? null : (
        <Suspense fallback={<p className="text-base text-text-muted">Looking for anything left…</p>}>
          <BeforeYoureDone staff={staff} userId={u.id} />
        </Suspense>
      )}

      <div className="flex flex-col gap-4">
        <h2>Change name or app role</h2>
        <EditUserForm id={u.id} name={u.name} appRole={u.appRole} />
      </div>

      <div className="flex flex-col gap-4">
        <h2>Receipts</h2>
        <FinanceSwitch id={u.id} on={u.financeAccess} />
      </div>

      <div className="flex flex-col gap-4">
        <h2>Communications</h2>
        {u.appRole === "admin" ? <p className="text-base">Admins always have communications access.</p> : <CommunicationsSwitch id={u.id} on={u.communicationsAccess} />}
      </div>

      <div className="flex flex-col gap-4">
        <h2>{u.active ? "Deactivate" : "Reactivate"}</h2>
        <p className="text-base">
          {u.active
            ? "Deactivating signs them out everywhere at once, and they can't sign in. Their receipts and history stay."
            : "A reactivated user can request a sign-in link again."}
        </p>
        <ActiveForm id={u.id} active={u.active} isSelf={u.id === staff.userId} />
      </div>
    </section>
  );
}
