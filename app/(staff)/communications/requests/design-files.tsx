import { Download } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import type { DesignView } from "@/data/access/communications-design";

/** Story 22.13: the files that go with the brief. Their form takes them by hand, so they come down in one go. */
export function DesignFiles({ design }: { design: DesignView }) {
  const { count, addedSince } = design.files;
  if (count === 0 && addedSince === 0) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-(--radius) bg-accent-soft px-3 py-2" data-testid="design-files">
      <p className="m-0 flex flex-col text-sm">
        <span className="font-semibold">Files</span>
        {count > 0 ? <span>{design.state === "to_send" ? `${count} to add to their form` : count}</span> : null}
        {addedSince > 0 ? <span>{addedSince} added since it was sent</span> : null}
      </p>
      {count > 0 ? (
        <a href={`/communications/requests/${design.requestId}/files`} download className={`${button({ variant: "secondary" })} min-h-11`}>
          <Download size={16} />
          Download all
        </a>
      ) : null}
    </div>
  );
}
