/** Stable element ids on the Templates page, so focus can follow a template from one list to the other. */

export const retireButtonId = (id: string, retired: boolean) => `${retired ? "restore" : "retire"}-template-${id}`;

export const LIST_HEADING_IDS = { active: "active-templates-heading", retired: "retired-templates-heading" } as const;
