import type { Metadata } from "next";
import { getAskForm } from "@/data/access/communications-requests";
import { blankAnswers } from "@/data/communications/request";
import { Refused } from "@/components/display/refused";
import { load, one } from "../../load";
import { AskForm } from "../ask-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "New request · Communications" };

/** Story 22.5: the one form everything starts from, for staff and for whoever handles requests. */
export default async function AskPage({ searchParams }: { searchParams: Promise<{ event?: string | string[] }> }) {
  const asked = one((await searchParams).event) ?? null;
  const found = await load((actor) => getAskForm(actor, null, undefined, asked));
  if (!found) return <Refused />;
  const { today, deadlines, me, people, event } = found.data;
  const blank = blankAnswers();
  return (
    <AskForm
      today={today}
      deadlines={deadlines}
      people={people}
      event={event}
      start={{ what: event?.name ?? "", audience: "", when: "date", date: event?.date ?? "", note: "", answers: event ? { ...blank, needs: ["tell"], time: event.time, place: event.place } : blank, askedBy: me, eventId: event?.id }}
    />
  );
}
