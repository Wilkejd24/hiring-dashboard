import type { Metadata } from "next";
import { getAskForm } from "@/src/access/communication-requests";
import { Refused } from "../../../refused";
import { load } from "../../load";
import { AskForm } from "../ask-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Ask for something · Communications" };

export default async function AskPage() {
  const found = await load((actor) => getAskForm(actor));
  if (!found) return <Refused />;
  return <AskForm today={found.data.today} start={{ what: "", audience: "", when: "date", date: "", note: "" }} />;
}
