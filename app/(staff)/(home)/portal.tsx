import { ExternalLink, Pin } from "@/components/icons/icons";
import { PortalGlyph } from "@/components/icons/portal-icon";
import { PORTAL_PLACE_LABELS, type PortalIcon, type PortalLinkItem, type PortalNotice } from "@/data/core/portal-model";

/**
 * Story 19.3: the notice and the links on Home, as the pictures approved on 2026-12-23. Every link leaves the app, so
 * it opens in a new tab and says so to a screen reader. Plain `<a>`: these are never routes of ours.
 */

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;
const NewTab = () => <span className="sr-only"> (opens in a new tab)</span>;
/** The whole card or row is the link's target; its name stays the link's words. */
const COVER = "text-text no-underline after:absolute after:inset-0 after:content-[''] hover:underline";

export function Notice({ notice }: { notice: PortalNotice }) {
  return (
    <aside aria-label="Notice" className="flex items-start gap-3 rounded-(--radius-lg) bg-accent-soft px-[18px] py-3.5" data-testid="home-notice">
      <span className="mt-0.5 shrink-0 text-accent-soft-text">
        <Pin size={18} />
      </span>
      <div className="min-w-0">
        <p className="m-0 break-words font-semibold">{notice.title}</p>
        {notice.line ? <p className="m-0 break-words text-sm text-espresso">{notice.line}</p> : null}
      </div>
    </aside>
  );
}

/** The colour behind a big button's icon, so neighbours differ at a glance. Hiring keeps the accent. */
const TONES: Record<PortalIcon, string> = {
  link: "bg-tile-slate",
  megaphone: "bg-tile-blue",
  receipt: "bg-sage",
  book: "bg-tile-blue",
  shield: "bg-sage",
  palette: "bg-tile-plum",
  wallet: "bg-sage",
  key: "bg-tile-slate",
  church: "bg-espresso",
  design: "bg-tile-plum",
  mail: "bg-tile-blue",
  calendar: "bg-tile-blue",
  folder: "bg-tile-slate",
  briefcase: "bg-espresso",
};

export function ButtonTile({ link }: { link: PortalLinkItem }) {
  return (
    <li className="relative flex gap-4 max-[759px]:items-center rounded-(--radius-lg) border border-border bg-surface p-4 shadow-card hover:bg-surface-subtle" data-testid="home-button">
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-(--radius) text-white ${TONES[link.icon] ?? "bg-tile-slate"}`}>
        <PortalGlyph icon={link.icon} size={20} />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <a href={link.url} {...NEW_TAB} className={`break-words font-semibold ${COVER}`}>
          {link.name}
          <span className="ml-1.5 inline-block align-[-1px] text-text-faint">
            <ExternalLink size={13} />
          </span>
          <NewTab />
        </a>
        {link.line ? <div className="break-words text-sm text-text-muted">{link.line}</div> : null}
      </div>
    </li>
  );
}

const panel = "overflow-hidden rounded-(--radius-lg) border border-border shadow-card";

function Guides({ links }: { links: PortalLinkItem[] }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5" aria-labelledby="home-guides-title" data-testid="home-guides">
      <h2 id="home-guides-title" className="m-0">
        {PORTAL_PLACE_LABELS.guide}
      </h2>
      <ul className={`m-0 list-none divide-y divide-divider bg-surface p-0 ${panel}`}>
        {links.map((l) => (
          <li key={l.id} className="relative flex items-center gap-3 px-[18px] py-3 hover:bg-surface-subtle max-[759px]:px-4">
            <span className="shrink-0 text-text-muted">
              <PortalGlyph icon={l.icon} size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <a href={l.url} {...NEW_TAB} className={`break-words font-semibold ${COVER}`}>
                {l.name}
                <NewTab />
              </a>
              {l.line ? <div className="break-words text-sm text-text-muted">{l.line}</div> : null}
            </div>
            <span className="shrink-0 text-text-faint">
              <ExternalLink size={14} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Tools({ links }: { links: PortalLinkItem[] }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5" aria-labelledby="home-tools-title" data-testid="home-tools">
      <h2 id="home-tools-title" className="m-0">
        {PORTAL_PLACE_LABELS.tool}
      </h2>
      {/* The 1px gaps over the divider colour draw the lines between cells. */}
      <ul className={`m-0 grid list-none grid-cols-2 gap-px bg-divider p-0 ${panel}`}>
        {links.map((l) => (
          <li key={l.id} className="relative flex min-h-12 min-w-0 items-center gap-3 bg-surface px-[18px] py-3 hover:bg-surface-subtle max-[759px]:px-4">
            <span className="shrink-0 text-text-muted">
              <PortalGlyph icon={l.icon} size={18} />
            </span>
            <a href={l.url} {...NEW_TAB} className={`min-w-0 break-words font-semibold ${COVER}`}>
              {l.name}
              <NewTab />
            </a>
          </li>
        ))}
        {links.length % 2 ? <li aria-hidden="true" className="bg-surface" /> : null}
      </ul>
    </section>
  );
}

/** Guides beside the tools on a wide screen, one under the other otherwise. Nothing at all when both are empty. */
export function Resources({ links }: { links: PortalLinkItem[] }) {
  const guides = links.filter((l) => l.place === "guide");
  const tools = links.filter((l) => l.place === "tool");
  if (guides.length === 0 && tools.length === 0) return null;
  return (
    <div className={`grid items-start gap-6 ${guides.length && tools.length ? "min-[1000px]:grid-cols-[1.35fr_1fr]" : ""}`}>
      {guides.length ? <Guides links={guides} /> : null}
      {tools.length ? <Tools links={tools} /> : null}
    </div>
  );
}
