import Link from "next/link";
import { Avatar } from "@/app/ui/avatar";
import { EmptyState } from "@/app/ui/empty-state";
import { Search } from "@/app/ui/icons";
import { actorFromSession } from "@/src/access";
import { SEARCH_FAILED_MESSAGE, searchCandidates, TOO_SHORT_MESSAGE, type SearchOutcome, type SearchResult } from "@/src/access/search";
import type { ActionResult } from "@/src/core/result";
import { stageLabelText } from "@/src/hiring/setup-definition";
import { outcomeLabel } from "@/src/hiring/model";
import { requireStaffSession } from "@/src/identity/session";
import { Refused } from "../refused";
import { RoleFilter } from "./role-filter";
import { errorFields } from "@/src/core/log";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/**
 * Turns snippet text into plain text and <mark> elements (E02-UX-94). The
 * text, OCR text included, is untrusted: it is only ever rendered as React
 * text, never as HTML. U+E000 starts a highlight and U+E001 ends it.
 */
function Highlighted({ text }: { text: string }) {
  const [first, ...rest] = text.split("");
  return (
    <>
      {first.replace(//g, "")}
      {rest.map((part, i) => {
        const end = part.indexOf("");
        const marked = end < 0 ? part : part.slice(0, end);
        const after = end < 0 ? "" : part.slice(end + 1).replace(//g, "");
        return (
          <span key={i}>
            <mark className="rounded-sm bg-[color-mix(in_srgb,var(--ccc-terracotta)_25%,white)] px-0.5 text-inherit">{marked}</mark>
            {after}
          </span>
        );
      })}
    </>
  );
}

function ResultRow({ result }: { result: SearchResult }) {
  return (
    <li className="flex items-start gap-3 border-b border-divider py-3.5 last:border-b-0" data-testid="search-result">
      <Avatar name={result.name} id={result.applicationId} />
      <div className="min-w-0 flex-1">
      <p>
        <Link
          href={`/roles/${result.roleId}/applications/${result.applicationId}`}
          className="font-semibold text-text no-underline hover:underline hover:decoration-2 hover:underline-offset-4"
          data-testid="search-result-name"
        >
          {result.name}
        </Link>{" "}
        <span className="text-sm text-text-muted">
          · {result.roleTitle} · {result.outcome ? outcomeLabel(result.outcome) : stageLabelText(result.stage)}
        </span>
      </p>
      {result.snippets.length > 0 ? (
        <ul className="mt-1 flex flex-col gap-1">
          {result.snippets.map((s, i) => (
            <li key={i} className="text-sm break-words" data-testid="search-snippet">
              <span className="eyebrow mr-1.5" data-testid="search-snippet-label">
                {s.label}
              </span>
              <span data-testid="search-snippet-text">
                “<Highlighted text={s.text} />”
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      </div>
    </li>
  );
}

/** Search results (E02-UX-90..97): `/search?q=…&role=…`. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; role?: string | string[] }> }) {
  const params = await searchParams;
  const q = one(params.q).trim();
  const role = one(params.role);
  const staff = await requireStaffSession();

  let result: ActionResult<SearchOutcome> | null;
  try {
    result = await searchCandidates(actorFromSession(staff), { q, role });
  } catch (error) {
    console.error("search.failed", errorFields(error));
    result = null;
  }
  if (result && !result.ok && result.error.code === "forbidden") return <Refused />;

  const done = result?.ok && result.data.status === "done" ? result.data : null;
  const tooShort = result?.ok && result.data.status === "too_short";
  const count = done?.results.length ?? 0;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="break-words">{done ? `“${done.q}”` : "Search"}</h1>
        </div>
        {done ? <RoleFilter q={done.q} roleId={done.roleId} roles={done.roles} /> : null}
      </div>

      <p role="status" aria-live="polite" className="text-sm text-text-muted" data-testid="search-status">
        {tooShort
          ? TOO_SHORT_MESSAGE
          : done
            ? `${count === 1 ? "1 candidate" : `${count} candidates`} · names, email addresses, notes and document text`
            : ""}
      </p>

      {result === null || (!result.ok && result.error.code !== "forbidden") ? (
        <div
          role="alert"
          className="rounded-(--radius) border border-l-4 border-border-strong bg-warning-bg px-3 py-2.5 text-sm text-warning-text"
          data-testid="search-error"
        >
          {result && !result.ok && result.error.code === "invalid_input" ? result.error.message : SEARCH_FAILED_MESSAGE}
        </div>
      ) : null}

      {done && count > 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface px-5 py-1.5 shadow-card">
          <ul data-testid="search-results">
            {done.results.map((r) => (
              <ResultRow key={r.applicationId} result={r} />
            ))}
          </ul>
        </div>
      ) : null}

      {done && count === 0 ? (
        <div className="rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="search-empty">
          <EmptyState
            icon={<Search size={20} />}
            title={<><span className="eyebrow block">No results</span><h2 className="break-words">Nothing matched &ldquo;{done.q}&rdquo;</h2></>}
            hint="Search looks at names, email addresses, notes and document text. Photos and some scans can't be searched."
          />
        </div>
      ) : null}
    </section>
  );
}
