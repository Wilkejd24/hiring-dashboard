import { ChevronLeft, ChevronRight } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";

const step = `${button({ variant: "secondary" })} min-h-11`;

/** Moves the calendar. A phone shows only the arrows. */
export function WeekNav({ earlier, later, home }: { earlier: string; later: string; home: string | null }) {
  return (
    <nav aria-label="Weeks" className="flex items-center gap-2">
      <Link href={earlier} aria-label="Earlier weeks" className={step}>
        <ChevronLeft size={18} />
        <span className="max-[759px]:hidden">Earlier</span>
      </Link>
      <Link href={later} aria-label="Later weeks" className={step}>
        <span className="max-[759px]:hidden">Later</span>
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
