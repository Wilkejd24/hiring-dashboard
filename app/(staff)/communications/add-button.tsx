import { Plus } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { button } from "@/app/ui/styles";

export function AddButton({ label = "Add" }: { label?: string }) {
  return (
    <Link href="/communications/requests/new" className={`${button()} min-h-11 px-5 text-base max-[759px]:flex-1`}>
      <Plus size={18} />
      {label}
    </Link>
  );
}
