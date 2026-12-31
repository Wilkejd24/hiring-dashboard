/**
 * Draws a Word file as elements, ready for the frame. They are made in a document of their own, where nothing loads
 * or runs, and cleaned before they are shown.
 */

import { parseAsync, renderDocument, type HElement } from "docx-preview";
import { cleanPage } from "./clean-page";
import { openWord } from "./open-word";

/** docx-preview's element maker, pointed at the inert document. */
function maker(doc: Document) {
  const make = (element: HElement | Node | string): Node => {
    if (typeof element === "string") return doc.createTextNode(element);
    if (element instanceof Node) return element;
    const { ns, tagName, className, style, children, ...properties } = element;
    if (tagName === "#comment") return doc.createComment("");
    const made = tagName === "#fragment" ? doc.createDocumentFragment() : doc.createElementNS(ns ?? "http://www.w3.org/1999/xhtml", tagName);
    if (made instanceof Element) {
      if (className) made.setAttribute("class", className);
      if (typeof style === "string") made.setAttribute("style", style);
      else if (style) Object.assign((made as HTMLElement).style, style);
      for (const [key, value] of Object.entries(properties)) {
        if (value !== undefined) (made as unknown as Record<string, unknown>)[key] = value;
      }
    }
    for (const child of children ?? []) made.appendChild(make(child));
    return made;
  };
  return make;
}

/** The drawn file: its styles and pages. Throws when it can't be shown, so nothing is ever a blank box. */
export async function drawWord(bytes: Uint8Array): Promise<Element[]> {
  const inert = document.implementation.createHTMLDocument("");
  const options = {
    h: maker(inert),
    useBase64URL: true,
    ignoreFonts: true,
    renderAltChunks: false,
    renderChanges: false,
    renderComments: false,
    // Pages break where Word says they do, not after every section.
    ignoreLastRenderedPageBreak: false,
    // Places tab stops, so dates set to the right edge stay there.
    experimental: true,
  };
  const parsed = await parseAsync(openWord(bytes), options);
  const drawn = cleanPage(await renderDocument(parsed, options));
  const pages = drawn.filter((element) => element.localName !== "style");
  const shows = pages.some((page) => page.textContent?.trim() || page.querySelector("img, image"));
  if (!shows) throw new Error("word: nothing to show");
  return drawn;
}
