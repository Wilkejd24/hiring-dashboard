import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/controls/link";
import { getBrief } from "@/data/access/communications-design";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { load } from "../../../load";
import { BriefForm } from "./brief-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Design brief · Communications" };

/** Stories 22.2 and 22.7: the design team's own questions, in their order, ready to copy into their form. */
export default async function BriefPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await load((actor) => getBrief(actor, id));
  if (!found) return <Refused />;
  if (!found.data) notFound();
  const brief = found.data;
  return (
    <section className="mx-auto flex w-full max-w-[1100px] flex-col gap-4">
      <Link href={`/communications/requests/${brief.requestId}`} className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-accent">
        ‹ {brief.what}
      </Link>
      <header className="flex flex-col gap-1">
        <h1>Design brief</h1>
        <p className="text-sm text-text-muted">Ready to copy into the design team’s form. Nothing is sent from here.</p>
      </header>
      {/* A new version starts the form again from what is stored. */}
      <BriefForm key={brief.design.version} brief={brief} />
      <SavedMessage />
    </section>
  );
}
