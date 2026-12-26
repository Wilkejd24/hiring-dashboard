import { receiptsOfferLaterAction, receiptsOfferShowAction } from "./actions";
import { darkButton, plainButton } from "@/components/getting-started/looks";

/** Story 19.10: at the top of a module's first page, the first time someone opens it. Either answer ends it. */
export function ReceiptsOffer() {
  return (
    <section aria-labelledby="offer-title" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card" data-testid="module-offer">
      <div className="min-w-0 flex-1 basis-64">
        <h2 id="offer-title">New to Receipts?</h2>
        <p className="text-sm text-text-muted">Try it with a made-up receipt and trip. Nothing is saved.</p>
      </div>
      <div className="flex gap-2 max-[759px]:w-full">
        <form action={receiptsOfferShowAction} className="max-[759px]:flex-1">
          <button type="submit" className={`${darkButton} w-full`}>
            Show me
          </button>
        </form>
        <form action={receiptsOfferLaterAction} className="max-[759px]:flex-1">
          <button type="submit" className={`${plainButton} w-full`}>
            Not now
          </button>
        </form>
      </div>
    </section>
  );
}
