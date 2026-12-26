"use client";

import { useState } from "react";
import { Card } from "@/components/display/card";
import { chipClass, type ChipVariant } from "@/components/display/chip";
import type { ResultView } from "@/data/access/candidates";
import {
  ASSESSMENT_EXPLAINERS,
  describeResult,
  type CliftonDomain,
  type TileModel,
} from "@/data/hiring/assessment-display";
import { assessmentKeys, assessmentTitle, type AssessmentKey } from "@/data/hiring/assessments";
import { formatDay } from "@/components/formatting/format";
import { documentLinkAction } from "./applications/[applicationId]/document-actions";
import { DocumentViewer, type ViewerDocument } from "@/components/files/document-viewer";

const DISC_VARIANT = { D: "danger", I: "warning", S: "success", C: "info" } as const;
const DOMAIN_VARIANT: Record<CliftonDomain, ChipVariant> = { Executing: "info", Influencing: "warning", "Relationship Building": "success", "Strategic Thinking": "accent" };
const WG_VARIANT = { geniuses: "success", competencies: "info", frustrations: "warning" } as const;

/** Live results, in the fixed assessment order, "Other" by name. */
function liveResults(results: ResultView[]): ResultView[] {
  const order = (r: ResultView) => assessmentKeys.indexOf(r.assessment);
  return results.filter((r) => r.supersededAt === null).sort((a, b) => order(a) - order(b) || (a.otherName ?? "").localeCompare(b.otherName ?? ""));
}

/** A tile chip: larger than a status chip, wraps on a phone. The words carry the meaning; colour only groups them. */
const tileChip = (variant: ChipVariant) => `${chipClass(variant)} !h-auto min-h-[26px] !whitespace-normal py-0.5 text-[13px]`;

function Raw({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <p className="mt-2 break-words text-sm text-text-muted" data-testid="assessment-unread">
      As typed: <span className="whitespace-pre-wrap text-text">{items.join(", ")}</span>
    </p>
  );
}

function Body({ model }: { model: TileModel }) {
  switch (model.kind) {
    case "enneagram":
      return (
        <div className="flex items-center gap-3">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-3xl font-bold tabular-nums text-accent-soft-text" aria-hidden>
            {model.type}
          </span>
          <div className="min-w-0">
            <p className="m-0 break-words text-lg font-semibold" data-testid="assessment-headline">
              {model.type} · {model.name}
            </p>
            {model.wing ? (
              <p className="m-0 text-sm text-text-muted">
                Wing {model.type}w{model.wing} · leans toward {model.wingName}
              </p>
            ) : null}
          </div>
        </div>
      );
    case "disc":
      return (
        <>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {model.styles.map((s) => (
              <li
                key={s.letter}
                className={`${tileChip(DISC_VARIANT[s.letter])} gap-1.5 ${s.primary ? "ring-2 ring-text ring-offset-1" : ""}`}
                data-testid={s.primary ? "disc-primary" : "disc-style"}
              >
                <b className="text-base">{s.letter}</b> {s.word}
                {s.primary ? <span className="text-xs font-semibold uppercase tracking-wide"> · Primary</span> : null}
              </li>
            ))}
          </ul>
          <Raw items={model.rest} />
        </>
      );
    case "working_genius":
      return (
        <dl className="m-0 flex flex-col gap-2">
          {model.rows.map((row) => (
            <div key={row.group} className="grid grid-cols-[7.5rem_1fr] items-start gap-x-3 max-[759px]:grid-cols-1 max-[759px]:gap-y-1">
              <dt className="pt-0.5 text-sm text-text-muted">{row.label}</dt>
              <dd className="m-0 flex flex-wrap gap-1.5">
                {row.items.length === 0 && row.rest.length === 0 ? <span className="text-sm text-text-muted">Not given</span> : null}
                {row.items.map((name) => (
                  <span key={name} className={tileChip(WG_VARIANT[row.group])}>
                    {name}
                  </span>
                ))}
                {row.rest.map((name) => (
                  <span key={`rest-${name}`} className={tileChip("neutral")}>
                    {name}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      );
    case "clifton":
      return (
        <>
          <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
            {model.themes.map((t) => (
              <li key={t.name} className="flex flex-wrap items-center gap-x-2 gap-y-1" data-testid="clifton-theme">
                <span className="w-5 text-right text-sm font-semibold tabular-nums text-text-muted">{t.rank}</span>
                <span className="font-semibold">{t.name}</span>
                {t.domain ? <span className={tileChip(DOMAIN_VARIANT[t.domain])}>{t.domain}</span> : null}
              </li>
            ))}
          </ol>
          <Raw items={model.rest} />
        </>
      );
    case "other":
    case "raw":
      return model.text ? <p className="m-0 whitespace-pre-wrap break-words text-[15px]">{model.text}</p> : null;
  }
}

function Tile({ r, onView }: { r: ResultView; onView: (docId: string) => void }) {
  const model = describeResult(r.assessment, r.fields);
  const title = assessmentTitle(r.assessment, r.otherName);
  return (
    <article className="flex min-w-0 flex-col gap-2.5 rounded-md border border-divider bg-surface-subtle p-3.5 max-[759px]:p-3" data-testid="assessment-tile" data-assessment={r.assessment}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h4 className="m-0 min-w-0 break-words text-[15px]">
          {title}
          {r.assessment === "other" ? <span className="text-sm font-normal text-text-muted"> · Other</span> : null}
        </h4>
        <span className="text-xs tabular-nums text-text-muted" data-testid="assessment-date">
          Added {formatDay(r.recordedAt)}
        </span>
      </header>
      {model ? <Body model={model} /> : <p className="m-0 text-sm text-text-muted">No result given.</p>}
      {r.notes ? <p className="m-0 whitespace-pre-wrap break-words text-sm text-text-muted">{r.notes}</p> : null}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <details className="min-w-0 flex-1 basis-full text-sm" data-testid="assessment-whats-this">
          <summary className="inline-flex min-h-8 cursor-pointer items-center font-semibold text-accent underline underline-offset-4 max-[759px]:min-h-11">What&apos;s this?</summary>
          <p className="m-0 mt-1 text-text-muted">{ASSESSMENT_EXPLAINERS[r.assessment as AssessmentKey]}</p>
        </details>
        {r.document ? (
          <button
            type="button"
            className="inline-flex min-h-8 items-center text-sm font-semibold text-accent underline underline-offset-4 max-[759px]:min-h-11"
            aria-label={`View report for ${title}`}
            onClick={() => onView(r.document!.id)}
            data-testid="assessment-view-report"
          >
            View report
          </button>
        ) : null}
      </div>
    </article>
  );
}

/**
 * The profile's Overview "Assessments" card: one scannable tile per live
 * result, read by `describeResult` (anything it cannot read shows as typed).
 * View report opens the result file in the document viewer. Shown only when
 * there are results; recording and correcting stay on the Application tab.
 */
export function OverviewAssessments({ results, applicantName, bare = false }: { results: ResultView[]; applicantName: string; bare?: boolean }) {
  const live = liveResults(results);
  const [viewing, setViewing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (live.length === 0) return null;
  const docs: ViewerDocument[] = live.flatMap((r) => (r.document ? [r.document] : []));

  async function download(doc: ViewerDocument) {
    setError(null);
    const result = await documentLinkAction(doc.id, "attachment").catch(() => null);
    if (!result?.ok) {
      setError(result?.error.message ?? "Couldn't open this file. Try again.");
      return;
    }
    const a = window.document.createElement("a");
    a.href = result.data.url;
    a.download = doc.fileName;
    a.rel = "noopener";
    window.document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const body = (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-3 max-[759px]:grid-cols-1">
        {live.map((r) => (
          <Tile
            key={r.id}
            r={r}
            onView={(id) => {
              const i = docs.findIndex((d) => d.id === id);
              if (i >= 0) setViewing(i);
            }}
          />
        ))}
      </div>
      {error ? (
        <p role="alert" className="mt-2 border-l-4 border-clay pl-2 text-sm font-semibold">
          {error}
        </p>
      ) : null}
      {viewing !== null && viewing < docs.length ? (
        <DocumentViewer documents={docs} index={viewing} applicantName={applicantName} onIndex={setViewing} onClose={() => setViewing(null)} onDownload={download} />
      ) : null}
    </>
  );
  // The compare page has its own section heading.
  return bare ? (
    body
  ) : (
    <Card title="Assessments" count={live.length} data-testid="overview-assessments">
      {body}
    </Card>
  );
}
