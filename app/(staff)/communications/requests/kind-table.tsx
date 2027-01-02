import { ChevronRight } from "@/components/icons/icons";
import { KINDS, type Need } from "@/data/communications/kinds";
import { KIND_ICON } from "./kind-icons";
import { quiet } from "./ask-fields";

const row = "grid w-full min-h-14 cursor-pointer grid-cols-[1.25rem_minmax(0,1fr)_1rem] items-center gap-x-3 px-4 py-3 text-left min-[760px]:grid-cols-[1.25rem_11rem_minmax(0,1fr)_1rem]";

/** Story 22.16: the first thing a new request asks. Buttons in a list, so each row is one press. */
export function KindTable({ pick, problem }: { pick: (need: Need) => void; problem?: string }) {
  return (
    <section aria-labelledby="kind-title" className="flex flex-col gap-3">
      <div>
        <h2 id="kind-title" className="m-0 text-lg">
          What kind of request is it?
        </h2>
        <p className={`m-0 ${quiet}`}>Pick the closest one. You can add another later.</p>
      </div>
      {problem ? (
        <span role="alert" className="text-[13px] font-semibold text-danger-text">
          {problem}
        </span>
      ) : null}
      <div className="overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card">
        <div aria-hidden="true" className={`${row} min-h-0! cursor-default! border-b border-divider py-2! text-[13px] font-semibold text-text-muted max-[759px]:hidden!`}>
          <span />
          <span>Kind</span>
          <span>Use it for</span>
        </div>
        <ul className="m-0 list-none divide-y divide-divider p-0">
          {KINDS.map(({ need, name, line, icon }) => {
            const Icon = KIND_ICON[icon];
            return (
              <li key={need}>
                <button type="button" className={`${row} border-0 bg-transparent text-text hover:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent`} onClick={() => pick(need)} data-testid={`kind-${need}`}>
                  <Icon size={20} className="text-accent" />
                  <span className="text-base font-semibold">{name}</span>
                  <span className="text-sm text-text-muted max-[759px]:col-start-2 max-[759px]:row-start-2">{line}</span>
                  <ChevronRight size={16} className="col-start-3 row-start-1 text-text-muted min-[760px]:col-start-4" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
