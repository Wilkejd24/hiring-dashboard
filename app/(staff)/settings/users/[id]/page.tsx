import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Avatar } from "@/components/display/avatar";
import { ChevronLeft, ChevronRight } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { link } from "@/components/controls/styles";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { accessOff, getUser, type UserSummary } from "@/data/access/users";
import { listPossessions } from "@/data/access/possessions";
import { lastWelcomeSent } from "@/data/access/welcome";
import { settledAccess } from "@/data/identity/permissions";
import { possessionSummary } from "@/data/offboarding/possession-kinds";
import { requireStaffSession } from "@/data/identity/session";
import { formatDateTime, formatSince } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { StatusBadge } from "../fields";
import { AccessForm } from "./access-form";
import { HasList } from "./has-list";
import { OffboardingRow } from "./offboarding-row";
import { NameForm } from "./person-forms";
import { PortalAccessOff, WhenTheyLeave } from "./portal-access";
import { BeforeYoureDone } from "@/components/receipts/leaving";
import { WelcomeRow } from "./welcome-row";

export const dynamic = "force-dynamic";

/** Story 19.22: one person, and what they can use. */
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
  const firstName = u.name.split(/\s+/)[0]!;
  const isSelf = u.id === staff.userId;
  const access = settledAccess({ appRole: u.appRole, onboardingLevel: u.onboardingLevel, receiptsLevel: u.receiptsLevel, communicationsLevel: u.communicationsLevel, financeAccess: u.financeAccess });
  const welcomed = u.active ? await lastWelcomeSent(actorFromSession(staff), u.id) : null;
  const off = u.active ? null : await accessOff(actorFromSession(staff), u.id);
  const has = await listPossessions(actorFromSession(staff), u.id);

  return (
    <section className="flex flex-col gap-5">
      <Link href="/settings/users" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-accent no-underline hover:underline">
        <ChevronLeft size={16} />
        People
      </Link>
      <div className="flex items-center gap-4">
        <Avatar name={u.name} id={u.id} size={56} />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="[overflow-wrap:anywhere]">{u.name}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-muted [overflow-wrap:anywhere]">
            {u.email} <StatusBadge active={u.active} />
          </p>
        </div>
      </div>

      {u.active ? null : (
        <Suspense fallback={<p className="text-base text-text-muted">Looking for anything left…</p>}>
          <BeforeYoureDone staff={staff} userId={u.id} />
        </Suspense>
      )}

      <h2>What {firstName} can use</h2>
      <AccessForm id={u.id} firstName={firstName} access={access} isSelf={isSelf} />

      {u.active ? <WelcomeRow id={u.id} sent={welcomed ? formatDateTime(welcomed) : null} /> : null}

      <Fold title={`What ${firstName} has`} line={possessionSummary(has)}>
        <HasList personId={u.id} lines={has} portalAccess={u.active} />
      </Fold>

      <Fold title="Name and history" line="Change the name, or see changes to this person">
        <NameForm key={u.name} id={u.id} name={u.name} />
        <p className="text-sm text-text-muted">Added {formatDateTime(u.createdAt)}</p>
        <ul className="m-0 flex list-none flex-wrap gap-x-5 p-0 text-sm">
          <li>
            <Link href={`/settings/access-log?record=${u.id}`} className={`${link} inline-flex min-h-11 items-center`}>
              Changes to this person
            </Link>
          </li>
          <li>
            <Link href={`/settings/access-log?user=${u.id}`} className={`${link} inline-flex min-h-11 items-center`}>
              Actions by this person
            </Link>
          </li>
        </ul>
      </Fold>

      {u.active ? (
        <WhenTheyLeave id={u.id} firstName={firstName} isSelf={isSelf}>
          {isSelf ? null : (
            <Suspense fallback={null}>
              <OffboardingRow staff={staff} personId={u.id} />
            </Suspense>
          )}
        </WhenTheyLeave>
      ) : (
        <PortalAccessOff id={u.id} since={off ? `Since ${formatSince(off.at)}, by ${off.by}` : null} />
      )}
    </section>
  );
}

function Fold({ title, line, children }: { title: string; line: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-(--radius-lg) border border-border bg-surface shadow-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 rounded-(--radius-lg) px-5 py-4 hover:bg-surface-subtle max-[759px]:px-4 [&::-webkit-details-marker]:hidden">
        <span className="flex flex-col">
          <span className="font-semibold">{title}</span>
          <span className="text-[13px] font-medium text-text-muted">{line}</span>
        </span>
        <ChevronRight size={18} className="shrink-0 group-open:rotate-90" />
      </summary>
      <div className="flex flex-col gap-3 border-t border-divider px-5 py-4 max-[759px]:px-4">{children}</div>
    </details>
  );
}
