/**
 * E12-REQ-01, 02: renders a job description (Markdown) safely, on the server
 * and the client. Only the listed elements ever reach the DOM: no raw HTML, no
 * `rehype-raw`, no `dangerouslySetInnerHTML`, and links only for http, https
 * and mailto. See `remarkJobDescription` for how unsupported syntax is shown.
 */
import type { ReactNode } from "react";
import Markdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { limitNesting, remarkJobDescription } from "@/src/hiring/description";

const ALLOWED_ELEMENTS = ["p", "br", "h3", "h4", "strong", "em", "ul", "ol", "li", "a"];
const SAFE_LINK = new Set(["http:", "https:", "mailto:"]);

function safeHref(href: string | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href.trim());
    if (!SAFE_LINK.has(url.protocol)) return null;
    // mailto: keeps only the address, so a link can't pre-fill cc, bcc or body.
    return url.protocol === "mailto:" ? `mailto:${url.pathname}` : url.href;
  } catch {
    return null;
  }
}

const components = {
  h3: ({ children }: { children?: ReactNode }) => <h3 className="mb-1.5 mt-[18px] text-base font-[650] first:mt-0">{children}</h3>,
  h4: ({ children }: { children?: ReactNode }) => <h4 className="mb-1.5 mt-4 text-[15px] font-[650] first:mt-0">{children}</h4>,
  p: ({ children }: { children?: ReactNode }) => <p className="mb-2.5 text-[15px] leading-[1.6] [overflow-wrap:anywhere]">{children}</p>,
  ul: ({ children }: { children?: ReactNode }) => <ul className="mb-2.5 list-disc pl-[22px] text-[15px] leading-[1.6]">{children}</ul>,
  ol: ({ children, start }: { children?: ReactNode; start?: number }) => (
    <ol start={typeof start === "number" && start !== 1 ? start : undefined} className="mb-2.5 list-decimal pl-[22px] text-[15px] leading-[1.6]">
      {children}
    </ol>
  ),
  li: ({ children }: { children?: ReactNode }) => <li className="my-0.5 [overflow-wrap:anywhere]">{children}</li>,
  strong: ({ children }: { children?: ReactNode }) => <strong className="font-bold">{children}</strong>,
  em: ({ children }: { children?: ReactNode }) => <em className="font-semibold not-italic">{children}</em>,
  a: ({ href, children }: { href?: string; children?: ReactNode }) => {
    const safe = safeHref(href);
    if (!safe) return <>{children}</>;
    return (
      <a href={safe} rel="nofollow noopener" className="font-semibold text-accent underline underline-offset-[3px]">
        {children}
      </a>
    );
  },
};

export function JobMarkdown({ source }: { source: string }) {
  return (
    <div className="job-markdown">
      <Markdown
        remarkPlugins={[[remarkGfm, { singleTilde: false }], remarkJobDescription, remarkBreaks]}
        allowedElements={ALLOWED_ELEMENTS}
        unwrapDisallowed
        // The `a` component's safeHref is the only gate for URLs; add the same check if `img` is ever allowed.
        urlTransform={(url) => url}
        components={components}
      >
        {limitNesting(source)}
      </Markdown>
    </div>
  );
}
