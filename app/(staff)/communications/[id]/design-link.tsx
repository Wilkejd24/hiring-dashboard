"use client";

import { useRouter } from "next/navigation";
import Link from "@/components/controls/link";
import { Palette } from "@/components/icons/icons";
import { button } from "@/components/controls/styles";
import type { ItemDesign } from "@/data/access/communications-design";
import { mayLeave } from "@/components/unsaved-work/leaving";
import { ErrorBox } from "@/components/forms/form-messages";
import { DesignChip } from "../requests/design-chip";
import { addDesignToItemAction } from "../actions";
import { useSave } from "@/components/forms/use-save";

/** Story 22.7: design lives on the item's request; this is the way to it, or to start it. */
export function DesignLink({ itemId, design }: { itemId: string; design: ItemDesign }) {
  const { save, pending, error } = useSave();
  const router = useRouter();
  return (
    <section aria-labelledby="design-title" className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card" data-testid="item-design">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="design-title" className="m-0 flex items-center gap-2 text-base">
          <Palette size={18} />
          Design
        </h2>
        {design ? <DesignChip step={design.step} /> : null}
      </div>
      {design ? (
        <Link href={`/communications/requests/${design.requestId}`} className={button({ variant: "secondary" })}>
          Open the design
        </Link>
      ) : (
        <button type="button" disabled={pending} className={button({ variant: "secondary" })} onClick={() => mayLeave() && save(() => addDesignToItemAction(itemId), null, (r) => router.push(`/communications/requests/${r.id}`))}>
          This needs design
        </button>
      )}
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
    </section>
  );
}
