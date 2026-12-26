"use client";

import { useState } from "react";
import { link } from "@/components/controls/styles";
import Link from "@/components/controls/link";
import type { TodayInterview } from "@/data/access/today";
import { formatChurchClock } from "@/data/hiring/slots";
import { DocumentViewer } from "../roles/[roleId]/applications/[applicationId]/document-viewer";
import { downloadDocument } from "../roles/[roleId]/applications/[applicationId]/overview-document";
import { ErrorBox } from "@/components/forms/form-messages";
import { CHURCH_TIME_ZONE } from "@/components/formatting/format";
import { actionClass, primaryClass } from "./looks";

const weekday = new Intl.DateTimeFormat("en-US", { timeZone: CHURCH_TIME_ZONE, weekday: "short", month: "short", day: "numeric" });

const videoLink = (i: TodayInterview): string | null => (i.placeKind === "meet" && i.meetUrl ? i.meetUrl : i.placeKind === "video" && i.place?.startsWith("https://") ? i.place : null);

/** Today's interviews, then "N more this week", which opens the rest of the coming week. */
export function Interviews({ today, later }: { today: TodayInterview[]; later: TodayInterview[] }) {
  const [week, setWeek] = useState(false);
  return (
    <section aria-labelledby="today-interviews" className="flex flex-col gap-2.5" data-testid="today-interviews">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="today-interviews">{today.length > 0 ? "Today’s interviews" : "Interviews this week"}</h2>
        {later.length > 0 ? (
          <button type="button" className={`${link} inline-flex min-h-8 items-center text-sm max-[759px]:min-h-11`} aria-expanded={week} onClick={() => setWeek(!week)} data-testid="today-week">
            {week ? "Hide the rest of the week" : `${later.length}${today.length > 0 ? " more" : ""} this week`}
          </button>
        ) : null}
      </div>
      {today.length > 0 || week ? (
        <ul className="m-0 list-none divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
          {today.map((i) => (
            <Interview key={i.interviewId} i={i} />
          ))}
          {week ? later.map((i) => <Interview key={i.interviewId} i={i} day={weekday.format(i.startsAt)} />) : null}
        </ul>
      ) : null}
    </section>
  );
}

function Interview({ i, day }: { i: TodayInterview; day?: string }) {
  const files = useInterviewFiles(i);
  return (
    <li className="flex flex-col gap-3 px-5 py-3.5 max-[759px]:px-4 min-[760px]:flex-row min-[760px]:items-center" data-testid="today-interview">
      <div className="flex min-w-0 flex-1 gap-4">
        <div className="w-24 shrink-0" data-testid="today-interview-when">
          {day ? <span className="block text-[13px] font-semibold text-text-muted">{day}</span> : null}
          <span className="block font-semibold tabular-nums">{formatChurchClock(i.startsAt)}</span>
          <span className="block text-[13px] text-text-muted">{i.lengthMinutes} min</span>
        </div>
        <div className="min-w-0">
          <p className="m-0">
            <Link href={`/roles/${i.roleId}/applications/${i.applicationId}`} prefetch={false} className="font-semibold text-text no-underline hover:underline">
              {i.name}
            </Link>
          </p>
          <p className="m-0 break-words text-sm text-text-muted">{[i.typeName ?? i.title, i.roleTitle, i.withNames.length ? `with ${list(i.withNames)}` : null].filter(Boolean).join(" · ")}</p>
          <InterviewWhere i={i} />
          {files.error}
        </div>
      </div>
      <InterviewButtons i={i} later={Boolean(day)} onResume={files.open} />
      {files.viewer}
    </li>
  );
}

/** The resume viewer of one interview row, and what went wrong with a download. */
export function useInterviewFiles(i: TodayInterview) {
  const [viewing, setViewing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  return {
    open: () => setViewing(0),
    error: error ? <ErrorBox>{error}</ErrorBox> : null,
    viewer:
      viewing !== null ? (
        <DocumentViewer
          documents={i.documents}
          index={viewing}
          applicantName={i.name}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
          onDownload={async (doc) => setError(await downloadDocument(doc))}
        />
      ) : null,
  };
}

/** Where to go or whom to call; a video link is the Join button instead. */
export function InterviewWhere({ i }: { i: TodayInterview }) {
  const where = i.placeKind === "phone" ? (i.place ? `Call ${i.place}` : "Phone") : videoLink(i) ? null : i.placeKind === "in_person" ? (i.place ?? "In person") : i.placeKind === "meet" ? "Google Meet" : (i.place ?? "Video call");
  const phoneHref = i.placeKind === "phone" && i.place && /\d{3}/.test(i.place) ? `tel:${i.place.replace(/[^\d+]/g, "")}` : null;
  if (!where) return null;
  return (
    <p className="m-0 break-words text-sm text-text-muted">
      {phoneHref ? (
        <a href={phoneHref} className={link}>
          {where}
        </a>
      ) : (
        where
      )}
    </p>
  );
}

export function InterviewButtons({ i, later = false, onResume }: { i: TodayInterview; later?: boolean; onResume: () => void }) {
  const video = videoLink(i);
  if (i.documents.length === 0 && !video) return null;
  return (
    <div className="flex shrink-0 gap-2">
      {i.documents.length > 0 ? (
        <button type="button" className={actionClass()} onClick={onResume} data-testid="today-resume">
          Resume<span className="sr-only"> of {i.name}</span>
        </button>
      ) : null}
      {video ? (
        <a href={video} target="_blank" rel="noopener noreferrer" className={later ? actionClass() : primaryClass()} data-testid="today-join">
          Join video<span className="sr-only"> (opens in a new tab)</span>
        </a>
      ) : null}
    </div>
  );
}

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
