"use client";

import { input } from "@/components/controls/styles";
import type { RequestView } from "@/data/access/communications-answers";
import type { PlanInput } from "@/data/access/request-to-plan";
import { chosenPlaces, planDates } from "@/data/communications/dates";
import { isDay, monthDay } from "@/data/communications/days";
import { LEVEL_NAMES, LEVELS, WEEKS_MAX, type Level, type Timing } from "@/data/communications/model";
import { off, on, over, pill, Problem } from "./ask-fields";

/** How big something is and where it goes on the plan: in the answer to a request, and when telling people is added later. */

export const list = "m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card";

/** Who plans it, by level, as the church's policy has it. */
const plannedBy = (level: number, asker: string) =>
  level === 1 ? "Communications plans this one." : level === 2 ? `You and ${asker} plan this one together.` : `${asker} plans this one, with your help.`;

type Props = { view: RequestView; value: PlanInput; fields: Record<string, string>; change: (patch: Partial<PlanInput>, ...touched: string[]) => void };

export function PlanFields({ view, value, fields, change }: Props) {
  const { today, answers, date, asker, mine } = view;
  const { places, taken } = (view.answering ?? view.promoting)!;
  const first = asker.split(" ")[0]!;
  const level = LEVELS.find((l) => l === value.level);
  const weeks = Number(value.weeks);
  const day = date ?? value.date;
  const timing: Timing | null = !isDay(day) ? null : date !== null || value.when === "event" ? { kind: "event", date: day } : Number.isInteger(weeks) && weeks >= 1 && weeks <= WEEKS_MAX ? { kind: "ongoing", start: day, weeks } : null;
  const daysOf = (placeId: string): string[] | null => {
    if (!level || !timing) return null;
    // The other ticked places count too: the featured email takes a day from the short one.
    const ids = value.placeIds.includes(placeId) ? value.placeIds : [...value.placeIds, placeId];
    return planDates(chosenPlaces(places, level as Level, ids), timing, level as Level, today).find((p) => p.placeId === placeId)?.days ?? [];
  };

  return (
    <>
      {date === null ? (
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-1.5 text-base font-semibold">When is it?</legend>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["event", "On a date"],
                ["ongoing", "Ongoing"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className={`${pill} ${value.when === key ? on : off}`}>
                <input type="radio" name="answer-when" className={over} checked={value.when === key} onChange={() => change({ when: key }, "eventDate", "startDate", "weeks")} />
                {label}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              {value.when === "event" ? "Date" : "Start telling people"}
              <input type="date" className={input} min={today} value={value.date} onChange={(e) => change({ date: e.target.value }, "eventDate", "startDate", "weeks")} />
            </label>
            {value.when === "ongoing" ? (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                How many weeks
                <input className={input} inputMode="numeric" value={value.weeks} onChange={(e) => change({ weeks: e.target.value }, "eventDate", "startDate", "weeks")} />
              </label>
            ) : null}
          </div>
          <Problem text={fields.eventDate ?? fields.startDate ?? fields.weeks} />
        </fieldset>
      ) : null}

      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-2 text-base font-semibold">How big is it?</legend>
        <div className="flex flex-wrap gap-2">
          {LEVELS.map((l) => (
            <label key={l} className={`${pill} ${value.level === l ? on : off}`}>
              <input type="radio" name="level" className={over} checked={value.level === l} onChange={() => change({ level: l, placeIds: places.filter((p) => (p.weeks[l] ?? 0) > 0).map((p) => p.id) }, "level", "places")} />
              {l} · {LEVEL_NAMES[l].name}
            </label>
          ))}
        </div>
        <p className="m-0 mt-2 text-sm text-text-muted">{level ? `${LEVEL_NAMES[level].line} ${mine ? "" : plannedBy(level, first)}` : "This fills in the usual places. You can change them."}</p>
        <Problem text={fields.level} />
      </fieldset>

      {level ? (
        <fieldset className="m-0 border-0 p-0" data-testid="answer-places">
          <legend className="mb-2 text-base font-semibold">Where it goes</legend>
          {answers.text.tellFrom ? <p className="m-0 mb-2 text-sm text-text-muted">{mine ? "You" : first} asked to start on {monthDay(answers.text.tellFrom)}.</p> : null}
          <ul className={list}>
            {places.map((p) => {
              const ticked = value.placeIds.includes(p.id);
              const days = daysOf(p.id);
              const full = p.spots === null ? [] : (days ?? []).filter((d) => (taken[p.id]?.[d] ?? 0) >= p.spots!);
              return (
                <li key={p.id}>
                  <label className="flex min-h-12 cursor-pointer flex-wrap items-center gap-x-3 px-4 py-2 text-sm">
                    <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={ticked} onChange={() => change({ placeIds: ticked ? value.placeIds.filter((x) => x !== p.id) : [...value.placeIds, p.id] }, "places")} />
                    <span className={`min-w-0 flex-1 ${ticked ? "font-semibold" : "text-text-muted"}`}>{p.name}</span>
                    <span className="text-text-muted">{days === null ? "" : days.length === 0 ? "No day left before it" : days.length === 1 ? monthDay(days[0]!) : `From ${monthDay(days[0]!)}`}</span>
                    {ticked && full.length > 0 ? <span className="basis-full pl-8 text-[13px] text-warning-text">Already full on {full.map(monthDay).join(", ")}. It will go over.</span> : null}
                  </label>
                </li>
              );
            })}
          </ul>
          <Problem text={fields.places} />
        </fieldset>
      ) : null}
    </>
  );
}
