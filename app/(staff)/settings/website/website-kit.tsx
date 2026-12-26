"use client";

import { useState } from "react";
import { input } from "@/components/controls/styles";
import { buttonSnippet, careersLink, embedUrl, iframeSnippet, IFRAME_TITLE } from "./kit";
import { Snippet } from "./snippet";

/** The three copy-paste pieces, the department picker and the live preview (E13-REQ-12). */
export function WebsiteKit({ origin, departments }: { origin: string; departments: string[] }) {
  const [department, setDepartment] = useState("");
  const careers = careersLink(origin);

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="kit-link" className="flex flex-col gap-3">
        <h2 id="kit-link">Careers page link</h2>
        <p className="m-0 max-w-[60ch] text-sm text-text-muted">Use this for a menu item or any text link. It always works.</p>
        <Snippet label="Careers link" value={careers} testId="snippet-link" />
      </section>

      <section aria-labelledby="kit-button" className="flex flex-col gap-3">
        <h2 id="kit-button">Button</h2>
        <p className="m-0 max-w-[60ch] text-sm text-text-muted">One styled button. It opens the careers page in a new tab.</p>
        <Snippet label="Button code" value={buttonSnippet(origin)} testId="snippet-button" />
      </section>

      <section aria-labelledby="kit-embed" className="flex flex-col gap-3">
        <h2 id="kit-embed">Embedded job list</h2>
        <p className="m-0 max-w-[60ch] text-sm text-text-muted">Shows the open positions inside a page. It scrolls inside its box, and each job opens in a new tab.</p>
        <div className="max-w-xs">
          <label htmlFor="kit-department" className="mb-1 block text-sm font-semibold">
            Department
          </label>
          <select id="kit-department" className={input} value={department} onChange={(e) => setDepartment(e.target.value)} data-testid="kit-department">
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <Snippet label="Embed code" value={iframeSnippet(origin, department)} testId="snippet-embed" />
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Preview</h3>
          <iframe
            key={department}
            src={embedUrl(origin, department).slice(origin.length)}
            title={IFRAME_TITLE}
            width="100%"
            height="520"
            loading="lazy"
            data-testid="kit-preview"
            className="block w-full max-w-[960px] rounded-(--radius-lg) border border-border bg-surface"
          />
        </div>
      </section>

      <section aria-labelledby="kit-steps" className="flex flex-col gap-3">
        <h2 id="kit-steps">Add it to The Church Co</h2>
        <ol className="m-0 flex max-w-[60ch] list-decimal flex-col gap-2 pl-6 text-base">
          <li>Menu link: add a menu item named “Careers” and paste the careers link as its address.</li>
          <li>Button or list: open Pages, then Visual Editor, then New Page Builder Block, then HTML Embed. Paste the code into the Code tab and Save.</li>
          <li>If the list does not show, use the link or the button instead, and tell the hiring team that the block strips iframes.</li>
        </ol>
      </section>
    </div>
  );
}
