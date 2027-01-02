import { descriptionWords, inspirationWords, type BriefAttachment } from "./attachment-brief";
import { longDay } from "./days";
import type { DesignDates } from "./design";
import { piecesOf } from "./design-pieces";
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
const EDIT_IN: Record<string, string> = { canva: "Canva", office: "Word or PowerPoint", google: "Google Docs or Slides" };

/** Story 22.14: what to make, and for a template or a change, that it is one. */
function makeLines({ text, lists }: Answers): (string | undefined)[] {
  const made = piecesOf(lists.pieces).map((p) => (p.id === "else" ? (text.pieceOther ?? p.label) : p.label));
  const first = `Make: ${made.join(", ")}`;
  if (text.make === "change") return [first, "This is a change to one we have."];
  if (text.make !== "template") return [first];
  const app = EDIT_IN[text.app ?? ""];
  const edit = app ? `We need one we can edit in ${app}, not only a finished file.` : "We need one we can edit. We are not sure yet in which program.";
  return [first, `This is a template we fill in ourselves. ${edit}`, text.fills && `Who fills it in: ${text.fills}`];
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
  // A size of their own goes in Content, which their list has a box for. Requests from before 22.14 keep it in the description.
  const ownSize = pieces.length > 0 ? text.dims : undefined;
  const sizes: (string | undefined)[] = [...(pieces.length > 0 ? pieces.map((p) => p.size) : used.map((u) => SIZE_OF[u])), ...(lists.paper ?? []), ownSize && "In the content area"];
  const yes = (answer: string | undefined) => (answer ? answer === "Yes" : null);
  const asked = (text.make === "template" && text.varies && `What changes, and what stays: ${text.varies}`) || (text.make === "change" && text.fix && `What should change: ${text.fix}`);
  return {
    title: what,
    finalized: yes(text.wordsFinal),
    content: [asked || text.words || [what, when, answers.place].filter(Boolean).join("\n"), ownSize && `Size: ${ownSize}`].filter(Boolean).join("\n"),
    firstDraftOn: dates.firstDraftOn,
    finalOn: dates.finalOn,
    sizes: SIZES.filter((s) => sizes.includes(s)),
    bleeds: printed,
    audience,
    inspiration: inspirationWords(text.links ?? "", attachments, BRIEF_TEXT_MAX) || "No examples given",
    description: descriptionWords([
      ...(pieces.length > 0 ? [...makeLines(answers), text.about] : [text.made, text.seen && `Who will see it, and what it should do: ${text.seen}`]),
      lists.look && `The look: ${lists.look.join(", ").replace("You choose", "you choose")}`,
      !ownSize && text.dims && `Size: ${text.dims}`,
      text.designWhy && `Why that day: ${text.designWhy}`,
    ]
      .filter(Boolean)
      .join("\n"), attachments, BRIEF_TEXT_MAX),
    fileTypes: FILE_TYPES.filter((t) => (t === ".pdf" ? printed : t === ".jpg" ? onScreen : t === ".png" && pieces.some((p) => p.id === "logo"))),
    stockPhotos: yes(text.photos),
  };
}
