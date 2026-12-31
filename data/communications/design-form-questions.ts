import { piecesOf, PIECES, type PieceId } from "./design-pieces";
import { copyQuestions, sidesQuestion, sizeQuestions } from "./print-questions";
import { NO_YES, same, type Given, type Question } from "./question";

/** Story 22.16: the questions of "Graphic design", in the form's order. */

const change = (g: Given) => g.text.make === "change";
const template = (g: Given) => g.text.make === "template";
const notChange = (g: Given) => !change(g);
const picked = (g: Given, ...ids: PieceId[]) => piecesOf(g.lists.pieces).some((p) => ids.includes(p.id));
export const onPaper = (g: Pick<Given, "lists">) => piecesOf(g.lists.pieces).some((p) => p.paper);
const flat = (g: Given) => picked(g, "flyer", "calendar", "else");
const printIt = (g: Given) => onPaper(g) && g.text.print === "yes";
/** Asked above the words for something new, and under "print it" for a change, which nothing above asked. */
const sized = (g: Given) => onPaper(g) && notChange(g);
const talks = (g: Given) => g.text.talk === "yes";

export const DESIGN_FORM_QUESTIONS: Question[] = [
  { kind: "many", key: "pieces", label: "What do you need made?", aside: "Pick all that fit", options: PIECES.map(({ id, label }) => ({ id, label })), needed: "Pick at least one." },
  { kind: "line", key: "pieceOther", label: "What is the something else?", example: "A sticker for name tags", needed: "Say what it is.", asked: (g) => picked(g, "else") },
  { kind: "one", key: "make", label: "Is it new, a change or a template?", fallback: "new", options: [{ id: "new", label: "New" }, { id: "change", label: "A change to one we have" }, { id: "template", label: "A template we fill in ourselves" }] },
  {
    kind: "one", key: "app", label: "Where will you fill it in?", needed: "Pick one. “Not sure” is fine.", asked: template,
    options: [{ id: "canva", label: "Canva" }, { id: "office", label: "Word or PowerPoint" }, { id: "google", label: "Google Docs or Slides" }, { id: "unsure", label: "Not sure" }],
  },
  { kind: "line", key: "fills", label: "Who will fill it in?", aside: "So we share it with them", example: "Office", asked: template },
  ...sizeQuestions("size2", "sizeOther", sized),
  {
    kind: "one", key: "shape", label: "Which way up?", fallback: "choose", options: [{ id: "tall", label: "Tall" }, { id: "wide", label: "Wide" }, { id: "choose", label: "You choose" }],
    asked: (g) => sized(g) && ["letter", "large", "postcard"].includes(g.text.size2 ?? ""),
  },
  sidesQuestion("sides", (g) => sized(g) && flat(g)),
  { kind: "lines", key: "varies", label: "What changes each time, and what stays?", example: "The month, the dates and the events change. Our name and address stay.", needed: "Say what changes and what stays.", asked: template },
  { kind: "lines", key: "fix", label: "What should change?", example: "The date is June 14. Take off the second phone number.", needed: "Say what should change.", asked: change },
  { kind: "file", key: "haveFiles", spot: "extra", label: "The one we have", aside: "If you can find it", asked: change },
  { kind: "lines", key: "about", label: "Tell us about it", hint: "What should people feel or do when they see it? Any idea you already have?", needed: "Tell us a little about it.", asked: notChange },
  {
    kind: "many", key: "look", label: "Which words fit the look?", aside: "Up to three", most: 3, asked: notChange,
    options: [...same("Warm", "Bold", "Peaceful", "Modern", "Playful", "Classic", "Simple", "Elegant"), { id: "You choose", label: "You choose", alone: true }],
  },
  { kind: "file", key: "inspirationFiles", spot: "inspiration", label: "Inspiration", aside: "If you have any", asked: notChange },
  { kind: "lines", key: "words", label: "What exact words must be on it?", hint: "Check names, dates and spelling.", example: "Soup Supper. 5:00 PM. Fellowship hall.", asked: (g) => notChange(g) && !template(g) },
  { kind: "one", key: "final", label: "Are the words final?", options: [{ id: "yes", label: "Yes" }, { id: "notyet", label: "Not yet" }], needed: "Pick one.", asked: (g) => notChange(g) && !template(g) },
  { kind: "one", key: "photos", label: "Do you need us to find photos?", fallback: "no", options: NO_YES, asked: (g) => notChange(g) && piecesOf(g.lists.pieces).some((p) => p.id !== "logo") },
  { kind: "day", key: "designBy", label: "When do you need it?", needed: "Choose a day." },
  { kind: "line", key: "designWhy", label: "Why that day?", aside: "If there is a reason" },
  { kind: "one", key: "print", label: "Do you want us to print it?", fallback: "no", options: NO_YES, asked: onPaper },
  ...sizeQuestions("size2", "sizeOther", (g) => printIt(g) && change(g)),
  ...copyQuestions({ count: "copies", paper: "paper", sides: "sides", staple: "staple", size: "size2" }, { asked: printIt, flat, booklet: (g) => picked(g, "booklet"), sides: change }),
  { kind: "one", key: "talk", label: "Would you like to talk it over first?", fallback: "no", options: NO_YES },
  { kind: "line", key: "meet", label: "When could you meet?", example: "Tuesdays before noon", needed: "Give us a day or time that works.", asked: talks },
];
