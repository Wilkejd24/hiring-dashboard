import { same, type Question } from "./question";

/** The questions of "Design something". */
export const DESIGN_QUESTIONS: Question[] = [
  {
    kind: "one", key: "size", label: "What kind of job is it?", needed: "Pick the closest one.",
    options: [{ id: "event", label: "One event or one piece" }, { id: "series", label: "A sermon series" }, { id: "shirts", label: "Shirts" }, { id: "booklet", label: "A booklet" }, { id: "big", label: "Something big, like Easter or VBS" }],
  },
  { kind: "lines", key: "made", label: "What do you need made?", hint: "List every piece now, so they all match.", example: "A slide, an invitation card and a picture for social.", needed: "List what you need made." },
  { kind: "many", key: "used", label: "Where will it be used?", options: same("Slides", "Social", "Something printed", "A logo", "Not sure"), needed: "Pick at least one. “Not sure” is fine." },
  { kind: "lines", key: "seen", label: "Who will see it, and what do you want them to feel or do?", example: "Neighbors who have never been here. Feel welcome, and come hungry.", needed: "Say who will see it and what it should do." },
  { kind: "many", key: "look", label: "Which words fit the look?", aside: "Up to three", options: same("Warm", "Bold", "Peaceful", "Modern", "Playful", "Classic", "Simple", "Elegant"), most: 3 },
  { kind: "lines", key: "words", label: "What exact words must be on it?", hint: "Keep it to one main message. Check names, dates and spelling.", example: "Soup Supper. February 21, 5:00 PM. Fellowship hall." },
  { kind: "line", key: "dims", label: "What size?", aside: "If you know", example: "Poster, or 5 by 7 inches" },
  { kind: "line", key: "links", label: "A link to something you like", aside: "If you have one", hint: "A picture, or something we made before. Say what you like about it.", example: "https://…  I like the colors", retired: true },
  { kind: "day", key: "designBy", label: "When do you need it?", needed: "Choose a day.", noDate: true },
  { kind: "line", key: "designWhy", label: "Why that day?", hint: "It helps us know what can move.", example: "New families start that Sunday", noDate: true },
];
