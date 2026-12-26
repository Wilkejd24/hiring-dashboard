"use client";

import { useRouter } from "next/navigation";
import { button } from "@/components/controls/styles";
import type { SaveError } from "@/components/forms/use-save";
import { ErrorBox } from "@/components/forms/form-messages";

/** Why nothing was saved. When the request changed or went since the page was drawn, a button shows it as it is now. */
export function Problem({ error, onReload }: { error: SaveError; onReload: () => void }) {
  const router = useRouter();
  return (
    <ErrorBox>
      <p className="m-0">{error.message}</p>
      {error.code === "conflict" || error.code === "not_found" ? (
        <button
          type="button"
          className={`${button({ variant: "secondary" })} mt-2`}
          onClick={() => {
            onReload();
            router.refresh();
          }}
        >
          Reload
        </button>
      ) : null}
    </ErrorBox>
  );
}
