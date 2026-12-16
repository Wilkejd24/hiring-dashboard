/**
 * E12-REQ-01, 02: the public job description is Markdown. This module holds the
 * one place that decides what the Markdown may contain (`remarkJobDescription`)
 * and the plain-text view used for meta descriptions and share cards
 * (`descriptionText`). The renderer (`app/ui/markdown.tsx`) uses the same plugin,
 * so the preview, the page and the plain text all agree.
 */
import type { Content, Parent, Root, Text } from "mdast";
import { toString as nodeText } from "mdast-util-to-string";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

const text = (value: string): Text => ({ type: "text", value });
const paragraph = (children: Content[]): Content => ({ type: "paragraph", children: children as never });

/**
 * Remark plugin: turns everything the description does not support into plain
 * text or paragraphs, so nothing is dropped silently (D2) and no HTML survives.
 * Raw HTML becomes literal text. Images become their alt text. Code, quotes,
 * tables, rules and footnotes become plain paragraphs. Headings are re-levelled (design D4: the page owns h1 and h2, so `#`/`##` are h3 and deeper is h4).
 */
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
