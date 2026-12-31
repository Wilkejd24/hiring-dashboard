import { descriptionWords, inspirationWords, type BriefAttachment } from "./attachment-brief";
import { longDay } from "./days";
import type { DesignDates } from "./design";
import type { Answers } from "./request";

/**
 * Story 22.7: the brief for the design team, filled from what the asker wrote. Its questions are the design team's own,
 * in their order. Nothing here names them or their website. Pure.
 */

export const SIZES = [
  "1920x1080",
  "1280x720",
  "1080x1920 story",
  "1080x1080 square",
  "1920x692 web banner",
  "820x360 Facebook cover",
  "Letter portrait",
  "Letter landscape",
  "Tabloid portrait",
  "Tabloid landscape",
  "4x6 postcard",
  "6x4 postcard",
  "In the content area",
  "4K",
  "Lower third",
  "Background slide",
  "Bumper video",
  "1080x1350 Instagram post",
] as const;
export const FILE_TYPES = [".jpg", ".png", ".pdf", "Adobe", "MP4"] as const;

export const BRIEF_TEXT_MAX = 4000;

export type BriefValues = {
  title: string;
  finalized: boolean | null;
  content: string;
  firstDraftOn: string;
  finalOn: string;
  sizes: string[];
  bleeds: boolean;
  audience: string;
  inspiration: string;
  description: string;
  fileTypes: string[];
  stockPhotos: boolean | null;
};

export const BRIEF_NAMES: Record<keyof BriefValues, string> = {
  title: "Title",
  finalized: "Is the text final?",
  content: "Content",
  firstDraftOn: "First draft",
  finalOn: "Final due date",
  sizes: "Sizes",
  bleeds: "Print bleeds",
  audience: "Target audience",
  inspiration: "Designs you like",
  description: "What are you looking for?",
  fileTypes: "File types",
  stockPhotos: "Do you need stock photos?",
};

/** What a request says, as far as a brief needs it. */
export type BriefFrom = { what: string; audience: string; onDate: string | null; answers: Answers; attachments?: readonly BriefAttachment[] };

const SIZE_OF: Record<string, (typeof SIZES)[number]> = { Slides: "1920x1080", Social: "1080x1080 square" };

/** The brief in the asker's own words. What only a person knows stays open, and a printed size is never guessed. */
export function fillBrief({ what, audience, onDate, answers, attachments = [] }: BriefFrom, dates: DesignDates): BriefValues {
  const { text, lists } = answers;
  const used = lists.used ?? [];
  const printed = used.includes("Something printed");
  const when = onDate ? [longDay(onDate), answers.time].filter(Boolean).join(", ") : "";
  const sizes = used.map((u) => SIZE_OF[u]);
  return {
    title: what,
    finalized: null,
    content: text.words || [what, when, answers.place].filter(Boolean).join("\n"),
    firstDraftOn: dates.firstDraftOn,
    finalOn: dates.finalOn,
    sizes: SIZES.filter((s) => sizes.includes(s)),
    bleeds: printed,
    audience,
    inspiration: inspirationWords(text.links ?? "", attachments, BRIEF_TEXT_MAX),
    description: descriptionWords([
      text.made,
      text.seen && `Who will see it, and what it should do: ${text.seen}`,
      lists.look && `The look: ${lists.look.join(", ")}`,
      text.dims && `Size: ${text.dims}`,
      text.designWhy && `Why that day: ${text.designWhy}`,
    ]
      .filter(Boolean)
      .join("\n"), attachments, BRIEF_TEXT_MAX),
    fileTypes: FILE_TYPES.filter((t) => (t === ".pdf" ? printed : t === ".jpg" ? used.some((u) => u !== "Something printed") || used.length === 0 : false)),
    stockPhotos: null,
  };
}
