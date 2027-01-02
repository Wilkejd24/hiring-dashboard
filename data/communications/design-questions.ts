import { PIECES, piecesOf } from "./design-pieces";
import { same, type Given, type Question } from "./question";

/** The questions of "Design something" (story 22.14), and the ones asked before it, for the requests that answered those. */

const change = (g: Given) => g.text.make === "change";
const template = (g: Given) => g.text.make === "template";
const notChange = (g: Given) => !change(g);
const onPaper = (g: Given) => notChange(g) && piecesOf(g.lists.pieces).some((p) => p.paper);
/** A size of their own: picked so, or typed on a request from before the sizes were a list. */
const ownSize = (g: Given) => onPaper(g) && (g.lists.paper?.includes("other") ?? g.text.dims !== undefined);
const yesNo = same("Yes", "No");
/** The paper sizes on the design team's form, by the names the brief ticks. */
export const PAPER_SIZES = [
  { id: "Letter portrait", label: "Letter, tall (8.5 × 11)" },
  { id: "Letter landscape", label: "Letter, wide (11 × 8.5)" },
  { id: "Tabloid portrait", label: "Tabloid, tall (11 × 17)" },
  { id: "Tabloid landscape", label: "Tabloid, wide (17 × 11)" },
  { id: "4x6 postcard", label: "Postcard, tall (4 × 6)" },
  { id: "6x4 postcard", label: "Postcard, wide (6 × 4)" },
];
const words = { kind: "lines", key: "words", label: "What exact words must be on it?", example: "Soup Supper. February 21, 5:00 PM. Fellowship hall." } as const;
const dims = { kind: "line", key: "dims", label: "What size?", aside: "If you know", example: "Poster, or 5 by 7 inches" } as const;
const look = { kind: "many", key: "look", label: "Which words fit the look?", aside: "Up to three", most: 3 } as const;
const looks = same("Warm", "Bold", "Peaceful", "Modern", "Playful", "Classic", "Simple", "Elegant");
const designBy = { kind: "day", key: "designBy", label: "When do you need it?", needed: "Choose a day.", noDate: true } as const;
const designWhy = { kind: "line", key: "designWhy", label: "Why that day?", example: "New families start that Sunday", noDate: true } as const;

const DESIGN_QUESTIONS: Question[] = [
  { kind: "many", key: "pieces", label: "What do you need made?", aside: "Pick all that fit", options: PIECES.map(({ id, label }) => ({ id, label })), needed: "Pick at least one." },
  { kind: "line", key: "pieceOther", label: "What is the something else?", example: "A sticker for name tags", needed: "Say what it is.", asked: (g) => piecesOf(g.lists.pieces).some((p) => p.id === "else") },
  { kind: "one", key: "make", label: "Is it new, a change or a template?", fallback: "new", options: [{ id: "new", label: "New" }, { id: "change", label: "A change to one we have" }, { id: "template", label: "A template we fill in ourselves" }] },
  {
    kind: "one", key: "app", label: "Where will you fill it in?", needed: "Pick one. “Not sure” is fine.", asked: template,
    options: [{ id: "canva", label: "Canva" }, { id: "office", label: "Word or PowerPoint" }, { id: "google", label: "Google Docs or Slides" }, { id: "unsure", label: "Not sure" }],
  },
  { kind: "line", key: "fills", label: "Who will fill it in?", aside: "So we share it with them", example: "Office", asked: template },
  { kind: "many", key: "paper", label: "What paper size?", aside: "If you know", options: [...PAPER_SIZES, { id: "other", label: "Another size" }], asked: onPaper },
  { kind: "line", key: "dims", label: "Which other size?", example: "5 by 7 inches", needed: "Say what size.", asked: ownSize },
  { kind: "lines", key: "varies", label: "What changes each time, and what stays?", example: "The month, the dates and the events change. Our name and address stay.", needed: "Say what changes and what stays.", asked: template },
  { kind: "lines", key: "fix", label: "What should change?", example: "The date is June 14. Take off the second phone number.", needed: "Say what should change.", asked: change },
  { kind: "lines", key: "about", label: "Tell us about it", hint: "What should people feel or do when they see it? Any idea you already have?", example: "Neighbors who have never been here. They should feel welcome, and come hungry.", needed: "Tell us a little about it.", asked: notChange },
  { ...look, options: [...looks, { id: "You choose", label: "You choose", alone: true }], asked: notChange },
  { ...words, hint: "Check names, dates and spelling.", asked: (g) => notChange(g) && !template(g) },
  { kind: "one", key: "wordsFinal", label: "Are the words final?", options: yesNo, needed: "Pick one." },
  { kind: "one", key: "photos", label: "Do you need us to find photos?", options: yesNo, needed: "Pick one." },
  designBy,
  { ...designWhy, aside: "If there is a reason" },
];

/** Asked before story 22.14, with the labels they were answered under. */
const OLD_QUESTIONS: Question[] = [
  {
    kind: "one", key: "size", label: "What kind of job is it?", needed: "Pick the closest one.",
    options: [{ id: "event", label: "One event or one piece" }, { id: "series", label: "A sermon series" }, { id: "shirts", label: "Shirts" }, { id: "booklet", label: "A booklet" }, { id: "big", label: "Something big, like Easter or VBS" }],
  },
  { kind: "lines", key: "made", label: "What do you need made?", hint: "List every piece now, so they all match.", example: "A slide, an invitation card and a picture for social.", needed: "List what you need made." },
  { kind: "many", key: "used", label: "Where will it be used?", options: same("Slides", "Social", "Something printed", "A logo", "Not sure"), needed: "Pick at least one. “Not sure” is fine." },
  { kind: "lines", key: "seen", label: "Who will see it, and what do you want them to feel or do?", example: "Neighbors who have never been here. Feel welcome, and come hungry.", needed: "Say who will see it and what it should do." },
  { ...look, options: looks },
  { ...words, hint: "Keep it to one main message. Check names, dates and spelling." },
  dims,
  { kind: "line", key: "links", label: "A link to something you like", aside: "If you have one", hint: "A picture, or something we made before. Say what you like about it.", example: "https://…  I like the colors", retired: true },
  designBy,
  { ...designWhy, hint: "It helps us know what can move." },
];

/**
 * Answers from before 22.14, or from a form left open while it arrived: no pieces, and one of the old questions among
 * them, even one emptied while being changed. Everything else gets the new questions.
 */
const isOld = ({ text, lists }: Given) => piecesOf(lists.pieces).length === 0 && (lists.used !== undefined || [text.size, text.made, text.seen].some((v) => v !== undefined));

export const designQuestions = (given: Given) => (isOld(given) ? OLD_QUESTIONS : DESIGN_QUESTIONS);
