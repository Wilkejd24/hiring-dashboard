import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { listWebsiteDepartments } from "@/data/access/website-kit";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { publicOrigin } from "./kit";
import { WebsiteKit } from "./website-kit";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Job listings page · Settings" };

/**
 * Epic 13, story 13.2 (E13-REQ-12, 13): the link, button and embedded job
 * list for the church website (The Church Co). `role.manage` only; anyone else
 * sees Not allowed and the refusal is recorded. Links use the app's public
 * origin setting, never the address this request came in on.
 */
export default async function WebsitePage() {
  const actor = actorFromSession(await requireStaffSession());
  let departments: string[];
  try {
    departments = await listWebsiteDepartments(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  const origin = publicOrigin();

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h2 className="m-0">Job listings page</h2>
        <p className="max-w-[60ch] text-base">Copy a link, a button or the open-positions list into the church website. Each one sends people to the careers page.</p>
      </div>
      {origin ? (
        <WebsiteKit origin={origin} departments={departments} />
      ) : (
        <p role="alert" className="max-w-[60ch] rounded-(--radius-lg) border border-border bg-surface px-4 py-3 text-base shadow-card">
          The app&apos;s public address is not set, so the snippets cannot be made yet. Ask an admin to set BETTER_AUTH_URL.
        </p>
      )}
    </section>
  );
}
