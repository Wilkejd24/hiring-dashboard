import { notFound } from "next/navigation";
import { ChevronLeft } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { SegmentedControl } from "@/components/controls/segmented-control";
import { actorFromSession } from "@/data/access";
import { getEveryone } from "@/data/access/time-off-everyone";
import { getMyTimeOff } from "@/data/access/time-off-views";
import { requireStaffSession } from "@/data/identity/session";
import { SavedMessage } from "@/components/display/saved-message";
import { AddButton } from "./add-button";
import { EveryoneView } from "./everyone";
import { MyYearView, YearNav } from "./my-year";

export const dynamic = "force-dynamic";
export const metadata = { title: "Time off" };

type Query = Record<"view" | "month" | "year", string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : null);

/**
 * One's own time off, by year (story 24.1), and for the approver everyone's (story 24.3). Days are
 * listed, not counted. Not there until time off is set up.
 */
export default async function TimeOffPage({ searchParams }: { searchParams: Promise<Partial<Query>> }) {
  const staff = await requireStaffSession();
  const actor = actorFromSession(staff);
  const { view, month, year } = await searchParams;
  const everyone = view === "mine" ? null : await getEveryone(actor, { month: one(month), year: one(year) });
  const mine = everyone ? null : await getMyTimeOff(actor, one(year));
  if (!everyone && !mine) notFound();
  const decides = !!everyone || mine!.decides;
  return (
    <section className={`mx-auto flex w-full flex-col gap-5 ${everyone ? "max-w-[960px]" : "max-w-[640px]"}`} data-testid={everyone ? "everyone-time-off" : "my-time-off"}>
      <header className="flex flex-col gap-1">
        <Link href="/" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-accent no-underline hover:underline">
          <ChevronLeft size={16} />
          Home
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1>{decides ? "Time off" : "My time off"}</h1>
          {everyone ? <AddButton today={everyone.today} /> : <YearNav today={mine!.today} year={mine!.year} decides={decides} />}
        </div>
      </header>
      {decides ? (
        <div className="self-start max-[759px]:self-stretch">
          <SegmentedControl
            block
            label="Whose time off"
            selected={everyone ? "everyone" : "mine"}
            segments={[
              { key: "everyone", label: "Everyone", href: "/time-off" },
              { key: "mine", label: "Mine", href: "/time-off?view=mine" },
            ]}
          />
        </div>
      ) : null}
      {everyone ? <EveryoneView data={everyone} /> : <MyYearView data={mine!} />}
      <SavedMessage />
    </section>
  );
}
