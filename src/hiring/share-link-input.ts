// What share link forms send, and the limits and messages of share links.

import * as z from "zod";

export const uuid = z.uuid();

export const SHARE_LINK_LABEL_MAX = 60;
export const VIEWER_NAME_MAX = 80;

export const ROLE_NOT_SHAREABLE = "Only an Open or On hold role can be shared.";
export const LINK_REVOKED = "This link was revoked. Create a new one.";
export const APPLICATION_NOT_SHAREABLE = "Only this role's open candidates can be on its link.";
export const PICK_ONE = "Pick at least one candidate.";

const noNul = (text: string) => !text.includes("\u0000");

const labelSchema = z
  .string({ error: "Enter a label." })
  .trim()
  .min(1, { error: "Enter a label." })
  .max(SHARE_LINK_LABEL_MAX, { error: `Keep the label to ${SHARE_LINK_LABEL_MAX} characters or fewer.` })
  .refine(noNul, { error: "Remove the unusual character from the label." });

const idList = z.array(uuid, { error: "Check the candidates." }).max(500).transform((ids) => [...new Set(ids)]);

/** E03-REQ-15, 18: label 1–60 characters, at least one candidate. */
export const createShareLinkSchema = z.object({
  label: labelSchema,
  applicationIds: idList.refine((ids) => ids.length > 0, { error: PICK_ONE }),
});
export type CreateShareLinkInput = z.infer<typeof createShareLinkSchema>;

/** E03-REQ-18: applications to add and to remove. */
export const linkApplicationsSchema = z.object({ add: idList.default([]), remove: idList.default([]) });
export type LinkApplicationsInput = z.infer<typeof linkApplicationsSchema>;

/** E03-REQ-26: the name a link holder types, 1–80 characters, trimmed. */
export const viewerNameSchema = z
  .string({ error: "Enter your name." })
  .trim()
  .min(1, { error: "Enter your name." })
  .max(VIEWER_NAME_MAX, { error: `Keep your name to ${VIEWER_NAME_MAX} characters or fewer.` })
  .refine(noNul, { error: "Remove the unusual character from your name." });

export const shareLinkIdSchema = uuid;
