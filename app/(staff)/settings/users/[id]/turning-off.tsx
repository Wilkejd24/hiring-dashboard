import { link } from "@/components/controls/styles";
import type { FullAccess } from "@/data/identity/permissions";
import type { InHandsView } from "../actions";
import { levelIndex, MODULE_LEVELS, type LeveledModule } from "../module-levels";

/** The modules this change turns off. */
export const goingOff = (from: FullAccess, to: FullAccess): LeveledModule[] => MODULE_LEVELS.filter((m) => levelIndex(m, from) > 0 && levelIndex(m, to) === 0);

const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
const titles = (off: LeveledModule[]) => list(off.map((m) => m.title));

export const turnOffTitle = (off: LeveledModule[], firstName: string) => `Turn off ${titles(off)} for ${firstName}?`;

const UNSEEN: Record<LeveledModule["key"], string> = {
  hiring: "any roles or candidates",
  onboarding: "new hires",
  receipts: "their receipts or mileage",
  communications: "the plan or requests",
};

const many = (n: number, one: string, plural = `${one}s`) => `${n} ${n === 1 ? one : plural}`;

type Line = { key: string; title: string; line: string; href?: string };

function linesFor(key: LeveledModule["key"], found: InHandsView, firstName: string): Line[] {
  const counted = (at: string, n: number, title: string, line: string): Line[] => (n ? [{ key: at, title, line }] : []);
  if (key === "hiring") {
    return [
      ...found.interviews.map((i) => ({ key: i.id, title: i.when ? `Interview, ${i.when}` : "Interview, no time picked yet", line: `${i.candidate} · ${i.roleTitle}`, href: i.href })),
      ...counted("hidden-interviews", found.hiddenInterviews, many(found.hiddenInterviews, "more interview"), "On roles you can’t see"),
      ...found.links.map((l) => ({ key: l.id, title: `Committee link, ${l.label}`, line: l.roleTitle, href: `/roles/${l.roleId}` })),
      ...counted("hidden-links", found.hiddenLinks, many(found.hiddenLinks, "more committee link"), "On roles you can’t see"),
      ...(found.calendar ? [{ key: "calendar", title: "The hiring calendar", line: "New interviews still go on the account they connected", href: "/settings/calendar" }] : []),
    ];
  }
  if (key === "onboarding") return counted("tasks", found.onboardingTasks, many(found.onboardingTasks, "onboarding task"), `${firstName} still sees and does these on Home`);
  if (key === "receipts") {
    const parts = [found.receipts ? many(found.receipts, "receipt") : "", found.trips ? many(found.trips, "trip") : ""].filter(Boolean);
    return counted("receipts", parts.length, `${list(parts)} not handed in`, "Kept, but can’t be handed in while Receipts is off");
  }
  return [
    ...counted("jobs", found.designJobs, many(found.designJobs, "design job"), `${firstName} still sees and does these on Home`),
    ...counted("plan", found.planItems, `${many(found.planItems, "thing")} on the plan`, `${found.planItems === 1 ? "It stays" : "They stay"} with ${firstName}’s name`),
  ];
}

/** Story 19.22: what turning these modules off means, and what is still in the person's hands. */
export function StillInHand({ off, firstName, found }: { off: LeveledModule[]; firstName: string; found: InHandsView }) {
  const lines = off.flatMap((m) => linesFor(m.key, found, firstName));
  const hiring = off.some((m) => m.key === "hiring");
  return (
    <>
      <p className="text-sm">
        {firstName} won’t see {list(off.map((m) => UNSEEN[m.key]))} as soon as you turn {off.length === 1 ? "it" : "them"} off.{lines.length ? ` Still in ${firstName}’s hands:` : ""}
      </p>
      {lines.length ? (
        <ul className="m-0 max-h-[40dvh] list-none divide-y divide-divider overflow-y-auto rounded-(--radius) border border-border p-0" data-testid="still-in-hand">
          {lines.map((l) => (
            <li key={l.key} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
              <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                <span className="font-semibold">{l.title}</span>
                <span className="text-[13px] font-medium text-text-muted">{l.line}</span>
              </span>
              {l.href ? (
                // A new tab, so what was chosen here is not lost.
                <a href={l.href} target="_blank" rel="noopener" aria-label={`Open ${l.title} in a new tab`} className={`${link} inline-flex min-h-11 items-center`}>
                  Open
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-[13px] font-medium text-text-muted">
        {lines.length && hiring ? "These stay as they are until you pick someone else. " : ""}
        {hiring ? `${firstName}’s notes are kept, and everything` : "Nothing is deleted, and everything"} is back if you turn {titles(off)} on again.
      </p>
    </>
  );
}
