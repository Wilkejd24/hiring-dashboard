/**
 * E12-REQ-01, 02: the public job description is Markdown. This module holds the
 * one place that decides what the Markdown may contain (`remarkJobDescription`)
 * and the plain-text view used for meta descriptions and share cards
 * (`descriptionText`). The renderer (`components/display/markdown.tsx`) uses the same plugin,
 * so the preview, the page and the plain text all agree.
 */
import type { Content, Parent, Root, Text } from "mdast";
import type { Element, Root as HastRoot, RootContent } from "hast";
import { toString as nodeText } from "mdast-util-to-string";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import rehypeStringify from "rehype-stringify";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

const text = (value: string): Text => ({ type: "text", value });
const paragraph = (children: Content[]): Content => ({ type: "paragraph", children: children as never });

/**
 * Remark plugin: turns everything the description does not support into plain
 * text or paragraphs, so nothing is dropped silently (D2) and no HTML survives.
 * Raw HTML becomes literal text. Images become their alt text. Code, quotes,
 * tables, rules and footnotes become plain paragraphs. Headings are re-levelled (design D4: the page owns h1 and h2, so `#`/`##` are h3 and deeper is h4).
 */
/** The only elements a description may render (design D2). */
export const ALLOWED_ELEMENTS = ["p", "br", "h3", "h4", "strong", "em", "ul", "ol", "li", "a"];
const SAFE_LINK = new Set(["http:", "https:", "mailto:"]);

/** A link target that may be shown as a link (http, https, mailto), or null. mailto keeps only the address. */
export function safeHref(href: string | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href.trim());
    if (!SAFE_LINK.has(url.protocol)) return null;
    return url.protocol === "mailto:" ? `mailto:${url.pathname}` : url.href;
  } catch {
    return null;
  }
}

/** Keeps pathological nesting (thousands of nested lists or quotes) from overflowing the parser. */
export function limitNesting(source: string): string {
  return source
    .replace(/^([ \t]*)((?:(?:[-*+]|\d{1,9}[.)])[ \t]+){3,})/gm, (_m, indent: string, markers: string) => indent + markers.split(/(?<=[ \t])(?=\S)/).slice(0, 2).join(""))
    .replace(/^([ \t]*>[ \t]*){4,}/gm, "> ")
    .replace(/^[ \t]{13,}/gm, "            ");
}

export function remarkJobDescription() {
  return (tree: Root) => {
    walk(tree);
  };
}

function walk(parent: Parent) {
  const out: Content[] = [];
  for (const child of parent.children as Content[]) {
    const isBlockParent = parent.type === "root" || parent.type === "listItem" || parent.type === "blockquote";
    switch (child.type) {
      case "html":
        out.push(isBlockParent ? paragraph([text(child.value)]) : text(child.value));
        continue;
      case "code":
        out.push(paragraph([text(child.value)]));
        continue;
      case "inlineCode":
        out.push(text(child.value));
        continue;
      case "image":
        out.push(text(child.alt ?? ""));
        continue;
      case "imageReference":
        out.push(text(child.alt ?? ""));
        continue;
      case "thematicBreak":
        out.push(paragraph([text("---")]));
        continue;
      case "definition":
      case "footnoteDefinition":
        continue;
      case "footnoteReference":
        out.push(text(`[^${child.label ?? child.identifier}]`));
        continue;
      case "yaml" as never:
        out.push(paragraph([text(String((child as { value?: string }).value ?? ""))]));
        continue;
      case "table": {
        for (const row of child.children) out.push(paragraph([text(row.children.map((cell) => nodeText(cell)).join(" "))]));
        continue;
      }
      case "delete":
        walk(child as Parent);
        out.push(...(child.children as Content[]));
        continue;
      case "blockquote":
        walk(child);
        out.push(...(child.children as Content[]));
        continue;
      case "heading":
        child.depth = child.depth <= 2 ? 3 : 4;
        break;
      default:
        break;
    }
    if ("children" in child) walk(child as Parent);
    out.push(child);
  }
  parent.children = out as never;
}

const BLOCKS = new Set(["paragraph", "heading", "listItem", "list", "root"]);

function collect(node: Content | Root, into: string[]) {
  if (node.type === "break") {
    into.push(" ");
    return;
  }
  if ("children" in node) {
    for (const child of node.children as Content[]) collect(child, into);
    if (BLOCKS.has(node.type)) into.push(" ");
    return;
  }
  into.push(nodeText(node));
}

/**
 * Plain text of a Markdown description: Markdown removed, whitespace
 * collapsed, cut at a word boundary with "…" (never longer than `max`).
 */
export function descriptionText(markdown: string, max = 160): string {
  const processor = unified().use(remarkParse).use(remarkGfm, { singleTilde: false }).use(remarkJobDescription).use(remarkBreaks);
  const tree = processor.runSync(processor.parse(limitNesting(markdown))) as Root;
  const parts: string[] = [];
  collect(tree, parts);
  const plain = parts.join("").replace(/\s+/g, " ").trim();
  if (plain.length <= max) return plain;
  const room = Math.max(0, max - 1);
  let cut = plain.slice(0, room + 1);
  const space = cut.lastIndexOf(" ");
  cut = space > 0 ? cut.slice(0, space) : plain.slice(0, room);
  return `${cut.replace(/[\s.,;:!?-]+$/, "")}…`;
}

/**
 * The words under the title on a job link's card: the line shown for the role (`listingHook`: its own, else the
 * AI-written one), else the start of its description. The public job page and the staff preview both use this.
 */
export function linkDescription(job: { listingHook: string | null; publicDescription: string }): string {
  return job.listingHook || descriptionText(job.publicDescription, 160) || "Open position at Christ Community Church.";
}

function cleanHast(nodes: RootContent[]): RootContent[] {
  const out: RootContent[] = [];
  for (const node of nodes) {
    if (node.type === "text") out.push(node);
    else if (node.type === "element") {
      const children = cleanHast(node.children as RootContent[]);
      if (!ALLOWED_ELEMENTS.includes(node.tagName)) out.push(...children);
      else if (node.tagName === "a") {
        const href = safeHref(typeof node.properties?.href === "string" ? node.properties.href : undefined);
        if (href) out.push({ type: "element", tagName: "a", properties: { href, rel: ["nofollow", "noopener"] }, children } as Element);
        else out.push(...children);
      } else out.push({ type: "element", tagName: node.tagName, properties: {}, children } as Element);
    }
  }
  return out;
}

/**
 * E12-REQ-12: the description as static HTML for the JobPosting data. Same
 * parser, plugin, element allowlist and link rules as `<JobMarkdown>`, so
 * nothing outside the allowlist can appear; text is escaped by the serialiser.
 */
export function descriptionHtml(markdown: string): string {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm, { singleTilde: false })
    .use(remarkJobDescription)
    .use(remarkBreaks)
    .use(remarkRehype)
    .use(rehypeStringify);
  const hast = processor.runSync(processor.parse(limitNesting(markdown))) as HastRoot;
  return processor.stringify({ type: "root", children: cleanHast(hast.children) } as HastRoot).trim();
}
