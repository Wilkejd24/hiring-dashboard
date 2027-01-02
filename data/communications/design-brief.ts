import { descriptionWords, inspirationWords, type BriefAttachment } from "./attachment-brief";
import { longDay } from "./days";
import type { DesignDates } from "./design";
import { piecesOf, type Piece } from "./design-pieces";
import { paperSize, sizeWords } from "./design-sizes";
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
export const EDIT_IN: Record<string, string> = { canva: "Canva", office: "Word or PowerPoint", google: "Google Docs or Slides" };

/** What was picked, in the list's order, each by its own name. */
export const madeLabels = ({ text, lists }: Answers): string[] => piecesOf(lists.pieces).map((p) => (p.id === "else" ? (text.pieceOther ?? p.label) : p.label));

/** For a template or a change, that it is one. */
export function templateLines({ text }: Answers): (string | undefined)[] {
  if (text.make === "change") return ["This is a change to one we have."];
  if (text.make !== "template") return [];
  const app = EDIT_IN[text.app ?? ""];
  const edit = app ? `We need one we can edit in ${app}, not only a finished file.` : "We need one we can edit. We are not sure yet in which program.";
  return [`This is a template we fill in ourselves. ${edit}`, text.fills && `Who fills it in: ${text.fills}`];
}

/** The size and why that day, when said. */
export const sizeAndDayLines = (answers: Answers): (string | undefined)[] => [sizeWords(answers) && `Size: ${sizeWords(answers)}`, answers.text.designWhy && `Why that day: ${answers.text.designWhy}`];

/** Story 22.14: what to make, and for a template or a change, that it is one. */
const makeLines = (answers: Answers) => [`Make: ${madeLabels(answers).join(", ")}`, ...templateLines(answers)];

/**
 * Story 22.16: what the newer form answers that was left open before. Nothing for a request from before it, whose brief
 * stays as it was.
 */
function answered({ form, text }: Answers, pieces: Piece[]): Partial<Pick<BriefValues, "finalized" | "stockPhotos">> {
  if (form !== 2) return {};
  // A template's words change each time; a change is to words that were already final.
  const finalized = text.make === "template" ? false : text.make === "change" ? true : text.final ? text.final === "yes" : null;
  return { finalized, stockPhotos: pieces.length > 0 && text.make !== "change" && text.photos === "yes" };
}

/** The brief in the asker's own words. What only a person knows stays open, and a printed size is never guessed. */
export function fillBrief({ what, audience, onDate, answers, attachments = [] }: BriefFrom, dates: DesignDates): BriefValues {
  const { text, lists } = answers;
  // None on a request from before 22.14, which says where it is used instead.
  const pieces = piecesOf(lists.pieces);
  const used = lists.used ?? [];
  const printed = pieces.length > 0 ? pieces.some((p) => p.print) : used.includes("Something printed");
  const onScreen = pieces.length > 0 ? pieces.some((p) => !p.print) : used.length === 0 || used.some((u) => u !== "Something printed");
  const when = onDate ? [longDay(onDate), answers.time].filter(Boolean).join(", ") : "";
  const newForm = answers.form === 2;
  // A size that is not on their list goes in Content, which their list has a box for.
  const ownSize = newForm && text.size2 === "other" ? text.sizeOther : undefined;
  const sizes: (string | undefined)[] = pieces.length > 0 ? [...pieces.map((p) => p.size), paperSize(answers), ownSize && "In the content area"] : used.map((u) => SIZE_OF[u]);
  const logo = newForm && pieces.some((p) => p.id === "logo");
  const asked = (text.make === "template" && text.varies && `What changes, and what stays: ${text.varies}`) || (text.make === "change" && text.fix && `What should change: ${text.fix}`);
  return {
    title: what,
    finalized: null,
    content: [asked || text.words || [what, when, answers.place].filter(Boolean).join("\n"), ownSize && `Size: ${ownSize}`].filter(Boolean).join("\n"),
    firstDraftOn: dates.firstDraftOn,
    finalOn: dates.finalOn,
    sizes: SIZES.filter((s) => sizes.includes(s)),
    bleeds: printed,
    audience,
    inspiration: inspirationWords(text.links ?? "", attachments, BRIEF_TEXT_MAX) || (newForm ? "No examples given" : ""),
    description: descriptionWords([
      ...(pieces.length > 0 ? [...makeLines(answers), text.about] : [text.made, text.seen && `Who will see it, and what it should do: ${text.seen}`]),
      lists.look && `The look: ${lists.look.join(", ").replace("You choose", "you choose")}`,
      ...sizeAndDayLines(answers),
    ]
      .filter(Boolean)
      .join("\n"), attachments, BRIEF_TEXT_MAX),
    fileTypes: FILE_TYPES.filter((t) => (t === ".pdf" ? printed : t === ".jpg" ? onScreen : t === ".png" ? logo : false)),
    stockPhotos: null,
    ...answered(answers, pieces),
  };
}
