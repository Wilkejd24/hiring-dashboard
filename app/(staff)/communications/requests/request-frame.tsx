import { Calendar } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { button } from "@/components/controls/styles";
import { field, name, Problem, tall } from "./ask-fields";

/** What stands around the questions, on the request form and the older one. */

export type FromEvent = { name: string; time: string; place: string };

export function FormTitle({ editing, event, focusRef }: { editing?: { id: string }; event?: FromEvent | null; focusRef?: React.Ref<HTMLHeadingElement> }) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <h1 ref={focusRef} tabIndex={focusRef ? -1 : undefined}>
          {editing ? "Change your request" : event ? event.name : "New request"}
        </h1>
        <Link data-cancel href={editing ? `/communications/requests/${editing.id}` : event ? "/communications/calendar" : "/communications/requests"} className="inline-flex min-h-11 items-center text-base font-semibold text-accent">
          Cancel
        </Link>
      </div>
      {event ? (
        <p className="m-0 flex items-center gap-2.5 rounded-(--radius) bg-accent-soft px-4 py-3 text-sm font-semibold text-accent-soft-text" data-testid="from-event">
          <Calendar size={18} className="shrink-0" />
          {event.time && event.place ? "The name, date, time and place are" : event.time ? "The name, date and time are" : event.place ? "The name, date and place are" : "The name and date are"} filled in from Planning Center.
        </p>
      ) : null}
    </>
  );
}

export function WhoAsked({ people, value, change, problem }: { people: { id: string; name: string }[]; value: string | undefined; change: (id: string) => void; problem?: string }) {
  return (
    <label className={field}>
      <span className={name}>Who asked?</span>
      <select className={tall} value={value} onChange={(e) => change(e.target.value)}>
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <Problem text={problem} />
    </label>
  );
}

export function ReadOver({ checked, change }: { checked: boolean; change: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold">
      <input type="checkbox" className="size-5 shrink-0 accent-accent" checked={checked} onChange={(e) => change(e.target.checked)} />
      Someone else has read this over
    </label>
  );
}

export function SendButton({ uploading, pending, live, editing, handles }: { uploading: boolean; pending: boolean; live: boolean; editing: boolean; handles: boolean }) {
  return (
    <button type="submit" className={`${button()} min-h-12 text-base max-[759px]:w-full min-[760px]:self-start min-[760px]:px-8`} disabled={pending || !live || uploading}>
      {uploading ? "Adding your files…" : pending ? "Sending…" : editing ? "Save changes" : handles ? "Add request" : "Send request"}
    </button>
  );
}
