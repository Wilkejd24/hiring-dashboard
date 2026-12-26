import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listKeepInMind, type KeptPerson } from "@/data/access/keep-in-mind";
import type { RecordFate } from "@/data/hiring/keep-in-mind";
import { KEPT_HIRED_LABEL } from "@/data/hiring/retention";
import { requireStaffSession } from "@/data/identity/session";
import { link } from "@/components/controls/styles";
import { formatDay, formatUtcDay } from "@/components/formatting/format";
import { Refused } from "@/components/display/refused";
import { KeptList, type KeptRow } from "./list";

export const dynamic = "force-dynamic";

const OUTCOME: Record<string, string> = { declined: "declined", withdrew: "withdrew", hired: "hired" };

function fateText(fate: RecordFate): string {
  switch (fate.kind) {
    case "dated":
      return `Record deletes ${formatUtcDay(fate.on)}`;
    case "on_hold":
      return "On legal hold: no deletion date";
    case "kept_hired":
      return KEPT_HIRED_LABEL;
    case "application_open":
      return "No deletion date yet: an application is still open";
    case "role_open":
      return "No deletion date yet: kept while the role is open";
    case "undated":
      return "No deletion date yet";
  }
}

/** Story 16.8: the keep-in-mind list, for people who manage candidates. */
export default async function KeepInMindPage() {
  const staff = await requireStaffSession();
  let kept: KeptPerson[];
  try {
    kept = await listKeepInMind(actorFromSession(staff));
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const rows: KeptRow[] = kept.map((k) => ({
    personId: k.personId,
    name: k.name,
    note: k.note,
    added: formatDay(k.addedAt),
    fate: fateText(k.fate),
    applications: k.applications.map((a) => ({
      applicationId: a.applicationId,
      roleId: a.roleId,
      roleTitle: a.roleTitle,
      status: a.outcome ? (OUTCOME[a.outcome] ?? a.outcome) : "active",
    })),
  }));

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="m-0 text-sm">
          <Link href="/roles" className={link}>
            Roles
          </Link>
        </p>
        <h1>Keep in mind</h1>
        <p className="m-0 text-sm text-text-muted">People to think of for a later role. Being here doesn&apos;t keep a record any longer.</p>
      </div>
      <KeptList rows={rows} />
    </section>
  );
}
