import type { Metadata } from "next";
import { getAddForm } from "@/src/access/communications";
import { Refused } from "../../refused";
import { ItemForm } from "../item-form";
import { load } from "../load";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Add · Communications" };

/** Straight onto the plan, with no request. Nothing links here since story 22.5: everything starts from the one form. */
export default async function AddPage() {
  const found = await load((actor) => getAddForm(actor));
  if (!found) return <Refused />;
  const { today, me, people, places } = found.data;
  return <ItemForm today={today} places={places} people={people} start={{ title: "", level: 0, when: "event", eventDate: "", eventTime: "", startDate: today, weeks: "4", ownerId: me, audience: "", notes: "" }} />;
}
