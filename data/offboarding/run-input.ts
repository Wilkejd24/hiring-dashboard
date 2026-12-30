// What the dialogs that start and change an offboarding send.

import * as z from "zod";
import { possessionKinds } from "./possession-kinds";

const day = z.iso.date({ error: "Enter the last day." });

export const startSchema = z.object({
  personId: z.uuid({ error: "Choose who is leaving." }),
  lastDay: day,
  runnerId: z.uuid({ error: "Choose who runs it." }),
  /** The kinds left ticked under "What do they have?". */
  has: z.array(z.enum(possessionKinds)),
});

export type StartInput = z.output<typeof startSchema>;

export const lastDaySchema = day;
