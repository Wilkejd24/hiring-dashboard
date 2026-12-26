import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAskForm } from "@/data/access/communications-requests";
import { Refused } from "@/components/display/refused";
import { load } from "../../../load";
import { AskForm } from "../../ask-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Change your request · Communications" };

/** Only the person's own, and only until it is answered. */
export default async function ChangeRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await load((actor) => getAskForm(actor, id));
  if (!found) return <Refused />;
  const { today, deadlines, request, attachments } = found.data;
  if (!request) notFound();
  return (
    <AskForm
      today={today}
      deadlines={deadlines}
      people={[]}
      editing={{ id: request.id, stamp: request.stamp }}
      attached={attachments}
      start={{ what: request.what, audience: request.audience, when: request.answers.when, date: request.date ?? "", note: request.note, answers: request.answers, askedBy: "" }}
    />
  );
}
