import type { Metadata } from "next";
import { getAskForm } from "@/src/access/communication-requests";
import { blankAnswers } from "@/src/communications/request";
import { Refused } from "../../../refused";
import { load } from "../../load";
import { AskForm } from "../ask-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "New request · Communications" };

/** Story 22.5: the one form everything starts from, for staff and for whoever handles requests. */
export default async function AskPage() {
  const found = await load((actor) => getAskForm(actor));
  if (!found) return <Refused />;
  const { today, me, people } = found.data;
  return <AskForm today={today} people={people} start={{ what: "", audience: "", when: "date", date: "", note: "", answers: blankAnswers(), askedBy: me }} />;
}
