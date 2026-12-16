import type { Content, Root } from "mdast";
import { toString as nodeText } from "mdast-util-to-string";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { limitNesting, remarkJobDescription } from "./description";

/**
 * Story 13.4 (E13-REQ-32): the description as plain text for pasting into a
 * board: Markdown marks removed, paragraphs kept apart by a blank line, list
 * items on their own lines ("- " or "1. "). Same parser and plugin as the
 * public page, so what is copied matches what is shown.
 */
export function descriptionPlain(markdown: string): string {
  const processor = unified().use(remarkParse).use(remarkGfm, { singleTilde: false }).use(remarkJobDescription).use(remarkBreaks);
  const tree = processor.runSync(processor.parse(limitNesting(markdown))) as Root;
  return blocks(tree.children as Content[]).join("\n\n").trim();
}

function inline(node: Content): string {
  if (node.type === "break") return "\n";
  if ("children" in node) return (node.children as Content[]).map(inline).join("");
  return nodeText(node);
}

function blocks(nodes: Content[]): string[] {
  const out: string[] = [];
  for (const node of nodes) {
    if (node.type === "list") {
      const lines = node.children.map((item, i) => {
        const marker = node.ordered ? `${(node.start ?? 1) + i}. ` : "- ";
        const inner = blocks(item.children as Content[]).join("\n").replace(/\n/g, "\n  ");
        return `${marker}${inner}`;
      });
      out.push(lines.join("\n"));
    } else if (node.type === "paragraph" || node.type === "heading") {
      const t = inline(node).trim();
      if (t) out.push(t);
    } else if ("children" in node) {
      out.push(...blocks(node.children as Content[]));
    } else {
      const t = nodeText(node).trim();
      if (t) out.push(t);
    }
  }
  return out;
}
