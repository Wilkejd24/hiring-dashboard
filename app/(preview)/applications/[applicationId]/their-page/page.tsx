import type { Metadata } from "next";
import Link from "@/components/controls/link";
import ApplyLayout from "@/app/(apply)/layout";
import MyLayout from "@/app/(apply)/my/layout";
import { Welcome } from "@/app/(apply)/my/welcome";
import { Refused } from "@/components/display/refused";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getHirePagePreview } from "@/data/access/onboarding-reads";
import { requireStaffSession } from "@/data/identity/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Preview · Christ Community Church", robots: { index: false, follow: false } };

/**
 * Story 20.1, "See their page": the new hire's page as they will see it, for staff with `onboarding.manage`, with
 * nothing to press. It never reads or writes the hire's own link. No staff shell.
 */
export default async function TheirPage({ params }: { params: Promise<{ applicationId: string }> }) {
  const { applicationId } = await params;
  const staff = await requireStaffSession();
  let page;
  try {
    page = await getHirePagePreview(actorFromSession(staff), applicationId);
  } catch (error) {
    if (isAccessRefused(error)) {
      return (
        <ApplyLayout>
          <MyLayout>
            <Refused />
          </MyLayout>
        </ApplyLayout>
      );
    }
    throw error;
  }
  if (!page) {
    return (
      <ApplyLayout>
        <MyLayout>
          <section className="flex flex-col gap-4" data-testid="not-available">
            <h1>Not available</h1>
            <p>There is no new hire page here. It exists once someone is hired, until onboarding is cancelled.</p>
            <Link href="/roles" className="inline-flex min-h-11 items-center underline">
              Back to Roles
            </Link>
          </section>
        </MyLayout>
      </ApplyLayout>
    );
  }
  return (
    <ApplyLayout>
      <div role="region" aria-label="Preview" className="bg-text text-white" data-testid="preview-banner">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
          <b>Preview</b>
          <span className="min-w-0 flex-1 text-sm">
            {page.welcome.firstName}&apos;s page. Buttons are turned off.{page.sent ? "" : " The welcome hasn't been sent yet."}
          </span>
          <Link
            href={`/onboarding/${applicationId}`}
            className="inline-flex min-h-11 items-center rounded-(--radius) border border-white/45 px-3.5 text-sm font-semibold text-white no-underline hover:bg-white/10 hover:no-underline"
          >
            Back to onboarding
          </Link>
        </div>
      </div>
      <MyLayout>
        <Welcome welcome={page.welcome} tasks={page.tasks} preview />
      </MyLayout>
    </ApplyLayout>
  );
}
