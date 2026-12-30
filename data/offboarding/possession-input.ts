import * as z from "zod";
import { NOTE_MAX, OTHER, possessionKinds } from "./possession-kinds";

const oneLine = (max: number, what: string) =>
  z
    .string()
    .trim()
    .max(max, { error: `Keep the ${what} to ${max} characters or fewer.` })
    .refine((v) => !/[\r\n]/.test(v), { error: `Keep the ${what} on one line.` });

const day = z.iso.date({ error: "Enter a date." });

/** One line of "What they have", as its dialog sends it. Only a thing they have keeps a note and a day. */
export const possessionSchema = z
  .object({
    kind: z.enum([...possessionKinds, OTHER], { error: "Choose what it is." }),
    /** The line's own id, for one added by hand. */
    id: z.uuid().nullish(),
    label: oneLine(NOTE_MAX, "name").nullish(),
    state: z.enum(["has", "no", "unknown"], { error: "Choose one." }),
    note: oneLine(NOTE_MAX, "note").nullish(),
    givenOn: z.preprocess((v) => (v === "" ? null : v), day.nullish()),
  })
  .superRefine((p, ctx) => {
    if (p.kind === OTHER && p.state === "has" && !p.label) ctx.addIssue({ code: "custom", path: ["label"], message: "Say what it is." });
  })
  .transform((p) => ({
    kind: p.kind,
    id: p.id ?? null,
    label: p.kind === OTHER ? (p.label ?? "") : null,
    state: p.state,
    note: p.state === "has" ? p.note || null : null,
    givenOn: p.state === "has" ? (p.givenOn ?? null) : null,
  }));

export type PossessionInput = z.output<typeof possessionSchema>;
