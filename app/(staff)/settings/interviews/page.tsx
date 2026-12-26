import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getInterviewTemplates } from "@/data/access/interview-templates";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { Templates } from "./templates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Interviews · Settings" };

/** Epic 16 story 6: the interview setups a new interview can start from. `role.manage` only. */
export default async function InterviewTemplatesPage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: Awaited<ReturnType<typeof getInterviewTemplates>>;
  try {
    data = await getInterviewTemplates(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 className="m-0">Interview templates</h2>
        <p className="max-w-[60ch] text-base">Save a kind of interview you hold often, then start from it when you schedule one.</p>
      </div>
      <Templates templates={data.templates} staff={data.staff} />
      <SavedMessage />
    </section>
  );
}
