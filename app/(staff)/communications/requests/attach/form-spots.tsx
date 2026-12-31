import { Paperclip } from "@/components/icons/icons";
import { SpotEditor } from "./spot-editor";
import type { Attachments } from "./use-attachments";

type Props = { attachments: Attachments; fields: Record<string, string> };

const quiet = "text-[13px] font-normal text-text-muted";

/** Story 22.13: inspiration, as part of "Design something". */
export function InspirationSpot({ attachments, fields }: Props) {
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 text-sm font-semibold">
        Do you have any inspiration? <span className={quiet}>Optional</span>
      </legend>
      <span className={quiet}>Something you’ve seen, or something we made before.</span>
      <SpotEditor spot="inspiration" attachments={attachments} fields={fields} />
    </fieldset>
  );
}

/** Story 22.14: for a change, the additional attachments are the one there is now, asked inside "Design something". */
export function OneWeHaveSpot({ attachments, fields }: Props) {
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 text-sm font-semibold">Where is the one we have?</legend>
      <span className={quiet}>Add the file or paste a link.</span>
      <SpotEditor spot="extra" attachments={attachments} fields={fields} />
    </fieldset>
  );
}

/** Its own part at the end of the form, whatever was asked for. */
export function ExtraSpot({ attachments, fields }: Props) {
  return (
    <section aria-labelledby="extra-title" className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card min-[760px]:p-5">
      <h2 id="extra-title" className="m-0 flex items-center gap-2 text-lg">
        <Paperclip size={20} className="shrink-0 text-accent" />
        Additional attachments <span className={quiet}>Optional</span>
      </h2>
      <p className={`m-0 ${quiet}`}>Anything we need to do the work: a template, a brand guide, a logo, a schedule.</p>
      <SpotEditor spot="extra" attachments={attachments} fields={fields} />
    </section>
  );
}
