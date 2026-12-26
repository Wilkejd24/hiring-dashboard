import { Plus } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";

export function AskButton({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  return (
    <Link href="/communications/requests/new" className={`${button({ variant })} min-h-11 px-5 text-base max-[759px]:flex-1`}>
      <Plus size={18} />
      New request
    </Link>
  );
}
