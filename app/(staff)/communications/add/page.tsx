import type { Metadata } from "next";
import Link from "@/app/ui/link";
import { link } from "@/app/ui/styles";
import { getAddForm } from "@/src/access/communications";
import { Refused } from "../../refused";
import { ItemForm } from "../item-form";
import { load, one } from "../load";
import { KeepFirst } from "./keep-first";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Add · Communications" };

export default async function AddPage({ searchParams }: { searchParams: Promise<{ request?: string | string[] }> }) {
  const asked = one((await searchParams).request) ?? null;
  const found = await load((actor) => getAddForm(actor, new Date(), asked));
  if (!found) return <Refused />;
  const { today, me, people, places, request } = found.data;
  // Answered or taken back since the list was drawn: adding here would make a second one.
  const answered = (
    <section className="mx-auto flex w-full max-w-[560px] flex-col gap-3">
      <h1>Already answered</h1>
      <p className="text-sm">This request has been answered or taken back.</p>
      <Link href="/communications" className={`${link} inline-flex min-h-11 items-center self-start`}>
        Back to Communications
      </Link>
    </section>
  );
  return (
    <KeepFirst key={asked ?? "new"} otherwise={answered}>
      {asked !== null && !request ? null : (
        <ItemForm
          today={today}
          places={places}
          people={people}
          from={request ?? undefined}
          start={{ title: request?.what ?? "", level: 0, when: "event", eventDate: request?.date ?? "", eventTime: "", startDate: today, weeks: "4", ownerId: me, audience: request?.audience ?? "", notes: request?.note ?? "" }}
        />
      )}
    </KeepFirst>
  );
}
