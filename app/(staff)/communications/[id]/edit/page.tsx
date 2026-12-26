import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getItem } from "@/data/access/communications";
import { Refused } from "@/components/display/refused";
import { ItemForm } from "../../item-form";
import { load } from "../../load";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Edit · Communications" };

export default async function EditItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await load((actor) => getItem(actor, id));
  if (!found) return <Refused />;
  if (!found.data) notFound();
  const { item, itemPlaces, places, people, today, canManage, event, eventChoices } = found.data;
  if (!canManage) return <Refused />;
  const input = {
    title: item.title,
    level: item.level,
    when: item.eventDate ? ("event" as const) : ("ongoing" as const),
    eventDate: item.eventDate ?? "",
    eventTime: item.eventTime ?? "",
    startDate: item.ongoingStart ?? today,
    weeks: String(item.ongoingWeeks ?? 4),
    ownerId: item.ownerId,
    audience: item.audience,
    notes: item.notes ?? "",
    eventId: event?.id ?? "",
  };
  const byHand = itemPlaces.flatMap((p) => {
    const days = p.days.filter((d) => d.byHand).map((d) => d.day);
    return days.length ? [{ place: places.find((x) => x.id === p.placeId)!.name, days }] : [];
  });
  // The event it has stays a choice after its day.
  const events = event && !eventChoices.some((e) => e.id === event.id) ? [event, ...eventChoices] : eventChoices;
  return <ItemForm today={today} events={events} places={places} people={people} start={input} editing={{ id: item.id, version: item.version, input, byHand }} />;
}
