/**
 * The last word on what a drawn Word file may contain: an element and attribute allow-list, links only to the web,
 * mail and telephone, pictures only from inside the file. The frame's content policy stands behind it.
 */

const HTML = "http://www.w3.org/1999/xhtml";
const SVG = "http://www.w3.org/2000/svg";
const MATHML = "http://www.w3.org/1998/Math/MathML";

const ELEMENTS: Record<string, ReadonlySet<string>> = {
  [HTML]: new Set("div section article header footer p span a br table colgroup col thead tbody tfoot tr td th img ul ol li sup sub h1 h2 h3 h4 h5 h6 b i u s strong em ins figure style".split(" ")),
  [SVG]: new Set("svg g rect ellipse circle line path polyline polygon text tspan image foreignObject".split(" ")),
  [MATHML]: new Set("math mrow mi mn mo ms mtext msup msub msubsup mfrac msqrt mroot mover munder munderover mtable mtr mtd mfenced".split(" ")),
};

const ATTRIBUTES = new Set(
  "class style colspan rowspan alt dir lang start type width height x y x1 y1 x2 y2 cx cy r rx ry d points fill stroke stroke-width viewBox transform".split(" "),
);

const SAFE_LINK = /^(https?:\/\/|mailto:|tel:)/i;
const INSIDE_FILE = /^data:/i;
/** A font the reader may not have gets a plain one after it, not the browser's serif. */
const FONT = /(font-family:\s*)([^;}]+)/g;

const styleText = (css: string) => css.replace(FONT, "$1$2, Carlito, Calibri, Arial, sans-serif").replace(/</g, "\\3C ");

function cleanElement(element: Element): void {
  for (const child of Array.from(element.children)) cleanElement(child);
  const name = element.localName;
  if (!ELEMENTS[element.namespaceURI ?? ""]?.has(name)) {
    element.remove();
    return;
  }
  const href = element.getAttribute("href");
  const source = element.getAttribute("src");
  for (const attribute of Array.from(element.attributes)) {
    if (!ATTRIBUTES.has(attribute.name)) element.removeAttributeNode(attribute);
  }
  const style = element.getAttribute("style");
  if (style) element.setAttribute("style", styleText(style));
  if (name === "style") element.textContent = styleText(element.textContent ?? "");
  if (name === "img") {
    if (source && INSIDE_FILE.test(source)) element.setAttribute("src", source);
    else element.remove();
  }
  if (name === "image") {
    if (href && INSIDE_FILE.test(href)) element.setAttribute("href", href);
    else element.remove();
  }
  if (name === "a") {
    if (href && SAFE_LINK.test(href.trim())) {
      element.setAttribute("href", href.trim());
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noopener noreferrer");
    } else {
      // Anything else is plain text.
      const plain = element.ownerDocument.createElement("span");
      plain.append(...Array.from(element.childNodes));
      element.replaceWith(plain);
    }
  }
}

/** Cleans the drawn nodes in place; comments and anything not allowed are dropped. */
export function cleanPage(nodes: Node[]): Element[] {
  const holder = nodes[0]?.ownerDocument?.createElement("div");
  if (!holder) return [];
  holder.append(...nodes);
  for (const child of Array.from(holder.children)) cleanElement(child);
  return Array.from(holder.children);
}
