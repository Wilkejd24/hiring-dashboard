import { ImageResponse } from "next/og";
import { shareFonts } from "./fonts";

/**
 * E12-REQ-08: the 1200×630 share image, laid out as the mockup's `?s=og` and
 * `?s=og-list`. `next/og` (satori) cannot read CSS variables, so the values
 * below repeat the DESIGN.md tokens they come from.
 */
const PORCELAIN = "#F7F2EB"; // --bg-public
const TEXT = "#24221F"; // --text
const MUTED = "#6B6762"; // --text-muted
const BRAND = "#BF6F42"; // --brand
const ACCENT = "#A65A31"; // --accent

export const SHARE_SIZE = { width: 1200, height: 630 } as const;
export const SHARE_CONTENT_TYPE = "image/png";
export const SHARE_CACHE = "public, max-age=600, s-maxage=600";

export type ShareCard = { kind: "list"; count: number } | { kind: "job"; title: string; meta: string };

/** Titles over about 28 characters step down in size (at most three lines). */
export function titleSize(title: string): number {
  if (title.length <= 28) return 84;
  if (title.length <= 48) return 68;
  return 56;
}

/**
 * The embedded Inter is Latin only and satori fetches emoji from a CDN at render
 * time, so anything else is left out of the image (the page itself shows it all).
 */
export function imageText(value: string): string {
  return value.replace(/[^\u0020-\u007E\u00A0-\u00FF\u2010-\u2027\u2122]/g, "").replace(/\s+/g, " ").trim();
}

function Card(card: ShareCard) {
  const list = card.kind === "list";
  const title = list ? "Join our team" : imageText(card.title) || "Open position";
  const meta = list ? (card.count === 0 ? "Check back soon" : card.count === 1 ? "1 open position" : `${card.count} open positions`) : imageText(card.meta);
  return (
    <div style={{ width: 1200, height: 630, display: "flex", flexDirection: "column", background: PORCELAIN, color: TEXT, fontFamily: "Inter", position: "relative" }}>
      <div style={{ display: "flex", flexDirection: "column", padding: "64px 72px 0 72px" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 30, fontWeight: 800 }}>
          <div style={{ display: "flex", width: 56, height: 56, borderRadius: 8, background: BRAND, alignItems: "center", justifyContent: "center", marginRight: 18 }}>
            <svg viewBox="0 0 24 24" width={34} height={34}>
              <path d="M12 2.5 4.5 5.5v5.8c0 4.6 3.1 8.7 7.5 10.2 4.4-1.5 7.5-5.6 7.5-10.2V5.5L12 2.5Z" fill="#FFFFFF" />
            </svg>
          </div>
          <span>Christ Community Church</span>
          <span style={{ color: MUTED, fontWeight: 500, marginLeft: 12 }}>· Careers</span>
        </div>
        <div
          style={{
            display: "block",
            lineClamp: 3,
            marginTop: 52,
            maxWidth: 1000,
            fontSize: titleSize(title),
            fontWeight: 800,
            textTransform: "uppercase",
            letterSpacing: "-0.01em",
            lineHeight: 1.04,
            wordBreak: "break-word",
          }}
        >
          {title}
        </div>
        {meta ? <div style={{ display: "block", lineClamp: 2, marginTop: 28, fontSize: 32, fontWeight: 500, color: MUTED, maxWidth: 800, wordBreak: "break-word" }}>{meta}</div> : null}
      </div>
      <div style={{ position: "absolute", right: 72, bottom: 72, display: "flex", background: ACCENT, color: "#FFFFFF", fontWeight: 800, fontSize: 28, padding: "16px 28px", borderRadius: 14 }}>
        {list ? "See open positions" : "Apply now"}
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 28, background: BRAND, display: "flex" }} />
    </div>
  );
}

/** The share image as a PNG response. */
export function shareImage(card: ShareCard, cache: string = SHARE_CACHE): ImageResponse {
  return new ImageResponse(<Card {...card} />, { ...SHARE_SIZE, fonts: shareFonts(), headers: { "cache-control": cache } });
}

/** "Department · Location · Type" for the job image. */
export function jobMeta(job: { department: string | null; location: string | null; typeLabel: string | null }): string {
  return [job.department, job.location, job.typeLabel].filter(Boolean).join(" · ");
}
