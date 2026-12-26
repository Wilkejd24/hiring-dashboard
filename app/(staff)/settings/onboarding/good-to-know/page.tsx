import type { Metadata } from "next";
import { actorFromSession, isAccessRefused } from "@/data/access";
import { getGoodToKnow } from "@/data/access/good-to-know";
import { GOOD_TO_KNOW_MAX } from "@/data/hiring/hire-page-model";
import { requireStaffSession } from "@/data/identity/session";
import { Refused } from "@/components/display/refused";
import { SavedMessage } from "@/components/display/saved-message";
import { SettingHeading } from "../../setting-heading";
import { GoodToKnowForm } from "./form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Good to know · Settings" };

/** Story 20.1: the short questions and answers on every new hire's page. `onboarding.manage` only. */
export default async function GoodToKnowPage() {
  const actor = actorFromSession(await requireStaffSession());
  let data: Awaited<ReturnType<typeof getGoodToKnow>>;
  try {
    data = await getGoodToKnow(actor);
  } catch (error) {
    if (isAccessRefused(error)) return <Refused />;
    throw error;
  }
  return (
    <section className="flex flex-col gap-4">
      <SettingHeading name="Good to know">Up to {GOOD_TO_KNOW_MAX} short questions with answers, shown on every new hire&apos;s page. For example: where to park and which door to use.</SettingHeading>
      <GoodToKnowForm key={data.updatedAt ?? "new"} items={data.items} updatedAt={data.updatedAt} />
      <SavedMessage />
    </section>
  );
}
