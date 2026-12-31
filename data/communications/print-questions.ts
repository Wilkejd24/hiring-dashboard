import { NO_YES, type Given, type Option, type Question, type TextKey } from "./question";

/** Story 22.16: how things are printed, asked the same of a design and of printing alone, and printing's own questions. Pure. */

/** One list of sizes. */
export const SIZE_OPTIONS: Option[] = [
  { id: "letter", label: "Letter page" },
  { id: "large", label: "Large page, 11 by 17" },
  { id: "postcard", label: "Postcard, 4 by 6" },
  { id: "other", label: "Another size" },
  { id: "unsure", label: "Not sure" },
];

/** One list of papers, in plain words. */
export const PAPER_OPTIONS: Option[] = [
  { id: "regular", label: "Regular paper" },
  { id: "thick", label: "Thick paper (cardstock)" },
  { id: "unsure", label: "Not sure, you choose" },
];

export const SIDES_OPTIONS: Option[] = [
  { id: "one", label: "One side" },
  { id: "both", label: "Both sides" },
];

type Asked = (given: Given) => boolean;

/** "What size?", and which when it is another. */
export function sizeQuestions(key: TextKey, otherKey: TextKey, asked: Asked): Question[] {
  return [
    { kind: "one", key, label: "What size?", options: SIZE_OPTIONS, needed: "Pick one. “Not sure” is fine.", asked },
    { kind: "line", key: otherKey, label: "What size is it?", example: "5 by 7 inches", needed: "Say what size.", asked: (g) => asked(g) && g.text[key] === "other" },
  ];
}

export const sidesQuestion = (key: TextKey, asked: Asked): Question => ({ kind: "one", key, label: "One side or both?", options: SIDES_OPTIONS, fallback: "one", asked });

type CopyKeys = { count: TextKey; paper: TextKey; sides: TextKey; staple: TextKey; size: TextKey };
type CopyRules = { asked: Asked; /** Loose pages, flyers or cards. */ flat: Asked; booklet: Asked; sides: Asked };

/** How many, on what paper, how many sides, and stapled or not. */
export function copyQuestions(keys: CopyKeys, { asked, flat, booklet, sides }: CopyRules): Question[] {
  return [
    { kind: "line", key: keys.count, label: "How many?", example: "150", needed: "Say how many, as a number.", count: true, asked },
    { kind: "one", key: keys.paper, label: "What paper?", options: PAPER_OPTIONS, needed: "Pick one. “Not sure” is fine.", asked: (g) => asked(g) && (flat(g) || booklet(g)) },
    sidesQuestion(keys.sides, (g) => asked(g) && flat(g) && sides(g)),
    {
      kind: "one", key: keys.staple, label: "Staple pages together?", fallback: "no", options: [NO_YES[0]!, { id: "yes", label: "Yes, in the top left corner" }],
      asked: (g) => asked(g) && flat(g) && g.text[keys.size] !== "postcard",
    },
  ];
}

const what = (id: string) => (g: Given) => g.text.printWhat === id;
const always = () => true;

export const PRINT_QUESTIONS: Question[] = [
  { kind: "file", key: "printHas", spot: "print", label: "The file to print", tick: "Communications already has the file", needed: "Add the file or a link, or tick that Communications has it." },
  {
    kind: "one", key: "printWhat", label: "What do you want printed?", needed: "Pick one.",
    options: [
      { id: "flat", label: "Pages, flyers or cards" },
      { id: "booklet", label: "Booklet" },
      { id: "poster", label: "Poster" },
      { id: "banner", label: "Banner" },
      { id: "nametags", label: "Name tags" },
      { id: "stickers", label: "Stickers" },
      { id: "else", label: "Something else" },
    ],
  },
  { kind: "line", key: "printWhatOther", label: "What is it?", example: "Table tents", needed: "Say what it is.", asked: what("else") },
  ...sizeQuestions("printSize", "printSizeOther", always),
  ...copyQuestions({ count: "printCopies", paper: "printPaper", sides: "printSides", staple: "printStaple", size: "printSize" }, { asked: always, flat: what("flat"), booklet: what("booklet"), sides: always }),
  { kind: "day", key: "printBy", label: "When do you need it?", needed: "Choose a day." },
];
