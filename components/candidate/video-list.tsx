// The videos an applicant linked to, as a list of links that open in a new tab.

import { videoSite } from "@/data/hiring/video-link";

/** D10: a plain link, never embedded, fetched or previewed. */
export function VideoList({ videos }: { videos: readonly { url: string; note: string }[] }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0" data-testid="video-answers">
      {videos.map((v, i) => (
        <li key={v.url} className="break-words text-[15px]">
          <a href={v.url} target="_blank" rel="noopener noreferrer" className="inline-block min-h-8 py-1 font-semibold text-espresso underline underline-offset-4 max-[759px]:min-h-11 max-[759px]:py-2.5">
            {v.note || `Video ${i + 1}`}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>{" "}
          <span className="text-sm text-text-muted">· {videoSite(v.url)}</span>
        </li>
      ))}
    </ul>
  );
}
