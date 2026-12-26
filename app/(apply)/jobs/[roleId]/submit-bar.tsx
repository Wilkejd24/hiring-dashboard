// The Submit button, which stays at the bottom of a phone's screen.

export function SubmitBar({ inert, pending }: { inert: boolean; pending: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 max-[759px]:sticky max-[759px]:bottom-0 max-[759px]:z-10 max-[759px]:-mx-4 max-[759px]:border-t max-[759px]:border-border max-[759px]:bg-surface max-[759px]:px-4 max-[759px]:py-3 max-[759px]:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-[759px]:shadow-pop" data-testid="apply-submit-bar">
      <button
        type="submit"
        disabled={inert ? undefined : pending}
        aria-disabled={inert ? true : undefined}
        aria-describedby={inert ? "preview-off" : undefined}
        className={`min-h-11 w-full rounded-(--radius) border border-accent bg-accent px-4 text-base font-semibold text-white sm:w-auto ${
          inert ? "cursor-not-allowed opacity-50" : "enabled:hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        }`}
      >
        {pending ? "Sending…" : "Submit application"}
      </button>
      {inert ? (
        <span id="preview-off" className="text-[13px] text-text-muted">
          Turned off in preview
        </span>
      ) : null}
    </div>
  );
}
