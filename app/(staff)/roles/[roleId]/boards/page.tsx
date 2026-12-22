import { headers } from "next/headers";
import type { Metadata } from "next";
import Link from "@/app/ui/link";
import { actorFromSession, isAccessRefused } from "@/src/access";
import { getBoards } from "@/src/access/board-posts";
import { getRole, ROLE_NOT_FOUND } from "@/src/access/roles";
import { descriptionHtml } from "@/src/hiring/description";
import { descriptionPlain } from "@/src/hiring/board-text";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../../../refused";
import { SavedMessage } from "../../ui";
import { NotAvailable, RoleHeader } from "../role-header";
import { BoardsList, type KitFields } from "./boards-list";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Post to job boards", robots: { index: false, follow: false } };

async function appOrigin(): Promise<string> {
  const configured = process.env.BETTER_AUTH_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through to the request's host
    }
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (/^localhost(:\d+)?$/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/** Story 13.4 (E13-REQ-31..36): Post to job boards. Needs `role.manage`; a refusal is recorded. */
export default async function BoardsPage({ params }: { params: Promise<{ roleId: string }> }) {
  const { roleId } = await params;
  const staff = await requireStaffSession();
  const actor = actorFromSession(staff);
  let view;
  let page;
  try {
    view = await getBoards(actor, roleId);
    page = view ? await getRole(actor, roleId) : null;
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  if (!view || !page) return <NotAvailable message={ROLE_NOT_FOUND} />;
  const origin = await appOrigin();
  const { role } = view;
  const fields: KitFields = {
    title: role.title,
    location: role.location,
    employmentType: role.employmentType,
    pay: role.pay,
    applyBy: role.applyBy,
    descriptionPlain: descriptionPlain(role.publicDescription),
    descriptionHtml: descriptionHtml(role.publicDescription),
  };
  return (
    <section className="flex flex-col gap-6">
      <RoleHeader role={page.role} tab="boards" manages />
      <div className="flex flex-col gap-2">
        <h2>Post to job boards</h2>
        <p className="max-w-[65ch] text-sm text-text-muted">
          Each board has the job ready to copy. Nothing is posted for you: open the board, paste, then mark it posted here so we can remind you to take it down.
        </p>
        {role.listed ? null : (
          <p className="max-w-[65ch] rounded-(--radius-lg) border border-border bg-surface px-4 py-3 text-sm shadow-card" data-testid="boards-unlisted-note">
            Open the role and take applications online to post it.
          </p>
        )}
      </div>
      <BoardsList roleId={role.id} listed={role.listed} origin={origin} fields={fields} posts={view.posts} counts={view.counts} today={view.today} />
      <p className="text-sm text-text-muted">
        Vanderbloemen: a search firm; contact them for a paid search.{" "}
        <Link href="https://vanderbloemen.com/jobs" target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-4">
          Vanderbloemen<span className="sr-only"> (opens in a new tab)</span>
        </Link>
      </p>
      <SavedMessage />
    </section>
  );
}
