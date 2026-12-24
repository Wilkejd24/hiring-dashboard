import { ChevronLeft, ChevronRight } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button, iconButton } from "@/app/ui/styles";

export function WeekNav({ earlier, later, home, earlierLabel, laterLabel }: { earlier: string; later: string; home: string | null; earlierLabel: string; laterLabel: string }) {
  return (
    <nav aria-label="Weeks" className="flex items-center gap-2">
      <Link href={earlier} aria-label={earlierLabel} className={iconButton()}>
        <ChevronLeft size={18} />
      </Link>
      <Link href={later} aria-label={laterLabel} className={iconButton()}>
        <ChevronRight size={18} />
      </Link>
      {home ? (
        <Link href={home} className={button({ variant: "ghost" })}>
          Back to this week
        </Link>
      ) : null}
    </nav>
  );
}
