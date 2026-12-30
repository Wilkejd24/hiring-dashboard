import * as z from "zod";
import { possessionKinds } from "./possession-kinds";
import { chosenWhos, STEP_DETAILS_MAX, STEP_TITLE_MAX } from "./step-kinds";

/** One step of the offboarding list, as the add and edit dialog sends it. */
export const stepSchema = z
  .object({
    title: z
      .string({ error: "Enter a title." })
      .trim()
      .min(1, { error: "Enter a title." })
      .max(STEP_TITLE_MAX, { error: `Keep the title to ${STEP_TITLE_MAX} characters or fewer.` })
      .refine((v) => !/[\r\n]/.test(v), { error: "Keep the title on one line." }),
    details: z
      .string()
      .trim()
      .max(STEP_DETAILS_MAX, { error: `Keep the details to ${STEP_DETAILS_MAX.toLocaleString("en-US")} characters or fewer.` })
      .nullish()
      .transform((v) => (v ? v : null)),
    who: z.enum(chosenWhos, { error: "Choose who does it." }),
    whoUserId: z.uuid({ error: "Choose a staff member." }).nullish(),
    takesBack: z.preprocess((v) => (v === "" ? null : v), z.enum(possessionKinds, { error: "Choose what it takes back." }).nullish()),
  })
  .superRefine((s, ctx) => {
    if (s.who === "user" && !s.whoUserId) ctx.addIssue({ code: "custom", path: ["whoUserId"], message: "Choose a staff member." });
  })
  .transform((s) => ({ ...s, whoUserId: s.who === "user" ? s.whoUserId! : null, takesBack: s.takesBack ?? null }));

export type StepInput = z.output<typeof stepSchema>;
