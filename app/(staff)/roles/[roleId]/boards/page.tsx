import { headers } from "next/headers";
import type { Metadata } from "next";
import Link from "@/components/controls/link";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getBoards } from "@/data/access/board-posts";
import { aiPostsAvailable, getRolePosts } from "@/data/access/role-posts";
import { getRole, ROLE_NOT_FOUND } from "@/data/access/roles";
import { CHURCH } from "@/data/core/church";
import { descriptionPlain } from "@/data/hiring/board-text";
import { descriptionHtml } from "@/data/hiring/description";
import { CHURCH_SHORT_NAME, isWritingDue } from "@/data/hiring/role-posts";
import { postsView } from "@/data/hiring/role-posts-view";
import type { ShortPostFields } from "@/data/hiring/short-posts";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { NotAvailable, RoleHeader } from "../role-header";
import { BoardsList } from "./boards-list";
import { PostingKit, type KitFields } from "./posting-kit";
import { ShortPosts } from "./short-posts";
import { WritingProvider } from "./writing";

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
  let posts;
  try {
    // getBoards is the permission check: the rest is read, at once, only when it lets the person in.
    view = await getBoards(actor, roleId);
    [page, posts] = view ? await Promise.all([getRole(actor, roleId), getRolePosts(actor, roleId)]) : [null, null];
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
  };
  const short: ShortPostFields = {
    title: role.title,
    // The pages say "Christ Community Church"; only Google's data uses the legal name.
    church: CHURCH_SHORT_NAME,
    town: CHURCH.address.locality,
    location: role.location,
    employmentType: role.employmentType,
    pay: role.pay,
    applyBy: role.applyBy,
    hook: role.hook,
  };
  const stored = posts?.row ?? null;
  const texts = postsView({
    origin,
    roleId: role.id,
    description: role.publicDescription,
    fields: short,
    hash: posts?.page.hash ?? "",
    written: stored?.written ?? null,
    writtenHash: stored?.writtenHash ?? null,
    edits: stored?.edits ?? {},
  });
  const copyable = (markdown: string) => ({ plain: descriptionPlain(markdown), html: descriptionHtml(markdown) });
  const available = aiPostsAvailable() && role.listed && Boolean(posts?.page.listed);
  // A role with no text for today's job page is written once, from the browser.
  const due = available && posts !== null && isWritingDue(posts);
  return (
    <section className="flex flex-col gap-6">
      <RoleHeader role={page.role} tab="boards" manages />
      <div className="flex flex-col gap-2">
        <h2>Post to job boards</h2>
        <p className="max-w-[65ch] text-sm text-text-muted">
          Nothing is posted for you: copy, paste on a board, then mark it posted.
        </p>
        {role.listed ? null : (
          <p className="max-w-[65ch] rounded-(--radius-lg) border border-border bg-surface px-4 py-3 text-sm shadow-card" data-testid="boards-unlisted-note">
            Open the role and take applications online to post it.{" "}
            <Link href={`/roles/${role.id}/setup?step=2`} className="font-semibold text-accent underline underline-offset-4">
              Go to Setup
            </Link>
          </p>
        )}
      </div>
      <WritingProvider key={role.id} roleId={role.id} available={available} due={due}>
        <PostingKit roleId={role.id} listed={role.listed} fields={fields} view={texts} shownText={copyable(texts.kit.text)} original={copyable(role.publicDescription)} />
        <BoardsList roleId={role.id} listed={role.listed} origin={origin} posts={view.posts} counts={view.counts} today={view.today} />
        <ShortPosts listed={role.listed} view={texts} counts={view.counts} />
      </WritingProvider>
      <SavedMessage />
    </section>
  );
}
