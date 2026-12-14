import Link from "next/link";
import type { RoleDetail } from "@/src/access/roles";
import { roleStatusLabel } from "@/src/hiring/model";
import { FlagBadges, RoleStatusBadge } from "../badges";
import { RoleStatusMenu } from "./status-menu";

/** E02-UX-06: title, status badge, flag badges; the status menu for the hiring manager; the tabs. */
export function RoleHeader({ role, tab, manages }: { role: RoleDetail; tab: "candidates" | "setup"; manages: boolean }) {
  const ended = role.status === "filled" || role.status === "closed";
  return (
    <div className="flex flex-col gap-3">
      <p className="eyebrow">
        <Link href="/" className="underline underline-offset-4">
          Roles
        </Link>{" "}
        ›
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl">{role.title}</h1>
          <RoleStatusBadge status={role.status} />
          <FlagBadges ministerial={role.ministerial} worksWithMinors={role.worksWithMinors} />
        </div>
        {manages ? <RoleStatusMenu roleId={role.id} title={role.title} status={role.status} /> : null}
      </div>
      {ended ? (
        <p className="rounded-lg border border-alabaster bg-white px-4 py-3 text-base" data-testid="close-out-summary">
          {roleStatusLabel(role.status)} · <b>Emailed attachments during this hire: {role.attachmentCount ?? 0}</b>
        </p>
      ) : null}
      <nav aria-label="Role" className="mt-2 flex gap-1 border-b border-alabaster">
        <TabLink href={`/roles/${role.id}`} current={tab === "candidates"}>
          Candidates
        </TabLink>
        <TabLink href={`/roles/${role.id}/setup`} current={tab === "setup"}>
          Setup
        </TabLink>
      </nav>
    </div>
  );
}

function TabLink({ href, current, children }: { href: string; current: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`-mb-px border-b-[3px] px-3.5 py-2 text-sm font-semibold ${current ? "border-terracotta" : "border-transparent"}`}
    >
      {children}
    </Link>
  );
}

/** E02-UX-101: a role or application that is not found. */
export function NotAvailable({ message }: { message: string }) {
  return (
    <section className="flex flex-col gap-4" data-testid="not-available">
      <h1 className="text-3xl">Not available</h1>
      <p className="text-base">{message}</p>
      <p>
        <Link href="/" className="font-semibold underline underline-offset-4">
          Back to Roles
        </Link>
      </p>
    </section>
  );
}
