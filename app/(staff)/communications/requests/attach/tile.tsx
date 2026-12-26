import { FileText, Link as LinkIcon } from "@/components/icons/icons";

/** Story 22.13: the small square beside an attachment: its picture, or what kind of thing it is. */
export function Tile({ id, link, hasSmall }: { id?: string; link: boolean; hasSmall: boolean }) {
  const square = "size-14 shrink-0 rounded-(--radius) min-[760px]:size-[76px]";
  // The file is private and small already: no image service.
  // eslint-disable-next-line @next/next/no-img-element
  if (id && hasSmall) return <img src={`/communications/requests/files/${id}?v=small`} alt="" className={`${square} object-cover`} />;
  const Icon = link ? LinkIcon : FileText;
  return (
    <span className={`${square} grid place-items-center ${link ? "bg-surface-sunken text-text-muted" : "bg-accent-soft text-accent"}`}>
      <Icon size={24} />
    </span>
  );
}
