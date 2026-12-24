import { ChevronLeft, ChevronRight } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button, iconButton } from "@/app/ui/styles";

const spoken = `${button({ variant: "secondary" })} min-h-11`;

export function WeekNav({ earlier, later, home, earlierLabel, laterLabel, words = false }: { earlier: string; later: string; home: string | null; earlierLabel: string; laterLabel: string; words?: boolean }) {
  return (
    <nav aria-label="Weeks" className="flex items-center gap-2">
      <Link href={earlier} aria-label={earlierLabel} className={words ? spoken : iconButton()}>
        <ChevronLeft size={18} />
        {words ? <span className="max-[759px]:hidden">Earlier</span> : null}
      </Link>
      <Link href={later} aria-label={laterLabel} className={words ? spoken : iconButton()}>
        {words ? <span className="max-[759px]:hidden">Later</span> : null}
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
