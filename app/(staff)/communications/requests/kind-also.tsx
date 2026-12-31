import { Plus } from "@/components/icons/icons";
import { ADDABLE, ALONE, NEED_LABELS, type Need } from "@/data/communications/kinds";
import { name, off, pill, quiet } from "./ask-fields";

/** Story 22.16: one more kind for the same request. A big event or something else is asked for by itself. */
export function KindAlso({ needs, add }: { needs: Need[]; add: (need: Need) => void }) {
  const offered = ADDABLE.filter((need) => !needs.includes(need));
  if (needs.some((need) => ALONE.includes(need)) || offered.length === 0) return null;
  return (
    <div className="flex flex-col gap-2" data-testid="kind-also">
      <span className={name}>
        Need something else for this too? <span className={quiet}>It stays one request</span>
      </span>
      <div className="flex flex-wrap gap-2">
        {offered.map((need) => (
          <button key={need} type="button" className={`${pill} ${off} gap-1.5`} onClick={() => add(need)} data-testid={`add-${need}`}>
            <Plus size={16} />
            {NEED_LABELS[need]}
          </button>
        ))}
      </div>
    </div>
  );
}
