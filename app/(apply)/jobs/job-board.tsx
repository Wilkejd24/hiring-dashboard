"use client";

import Link from "@/app/ui/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { employmentTypeLabel, EMPLOYMENT_TYPES, formatApplyBy } from "@/src/hiring/model";
import { Clock, MapPin } from "@/app/ui/icons";
import { cardPhotoFor } from "@/src/hiring/card-photos";
import { button, input } from "@/app/ui/styles";

/** What the list needs of a role: no description, so the page ships none of it. */
export type ListedRole = {
  id: string;
  title: string;
  department: string | null;
  location: string | null;
  employmentType: string | null;
  listingHook: string | null;
  cardPhoto: string | null;
  /** E13-REQ-21: last day to apply (`YYYY-MM-DD`), or null. */
  applyBy: string | null;
};

type Filters = { department: string; location: string; type: string };
const NO_FILTERS: Filters = { department: "", location: "", type: "" };

/** The page address's query string, as an external store: "" on the server, so hydration matches and every role shows without JavaScript. */
const URL_EVENT = "careers-url";
function subscribeUrl(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener(URL_EVENT, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(URL_EVENT, notify);
  };
}
const urlSearch = () => window.location.search;
const noSearch = () => "";

function subscribeWide(notify: () => void) {
  const query = window.matchMedia("(min-width: 760px)");
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}
const isWide = () => window.matchMedia("(min-width: 760px)").matches;
const notWide = () => false;

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });
const plural = (n: number) => `${n} ${n === 1 ? "position" : "positions"}`;

/** Distinct non-empty values, sorted. */
function distinct(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v)))].sort(byName);
}

/**
 * A tall photo card, like the church's: title, hook, type and location, "View
 * position". The one link stretches over the whole card.
 */
function Card({ role, eager }: { role: ListedRole; eager: boolean }) {
  const type = employmentTypeLabel(role.employmentType);
  const applyBy = formatApplyBy(role.applyBy);
  const photo = cardPhotoFor(role);
  return (
    <li
      data-testid="job"
      className="on-dark relative isolate flex min-h-[420px] w-full max-w-[380px] flex-col justify-end overflow-hidden rounded-[18px] bg-charcoal text-center text-white shadow-card has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-brand min-[760px]:min-h-[460px] min-[760px]:w-[calc(50%-0.5rem)] min-[1100px]:w-[calc(33.333%-0.75rem)]"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a resized static file */}
      <img
        src={`/careers/${photo.key}.webp`}
        alt={photo.alt}
        width={photo.width}
        height={photo.height}
        loading={eager ? "eager" : "lazy"}
        className="absolute inset-0 -z-20 size-full object-cover"
      />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(20,14,10,0.35)_0%,rgba(20,14,10,0.66)_40%,rgba(20,14,10,0.9)_100%)]" />
      <div className="flex flex-col items-center gap-3 px-5 pb-4 pt-24">
        <h3 className="church-serif break-words text-[2rem] leading-[1.1] [overflow-wrap:anywhere]">{role.title}</h3>
        {role.listingHook ? (
          <p className="max-w-full text-[17px] leading-snug [overflow-wrap:anywhere]" data-testid="job-hook">
            {role.listingHook}
          </p>
        ) : null}
        {type || role.location || applyBy ? (
          <p className="flex max-w-full flex-wrap justify-center gap-x-4 gap-y-1 text-sm font-semibold text-[#E8E6DC]" data-testid="job-meta-line">
            {type ? (
              <span className="inline-flex items-center gap-1.5">
                <Clock size={14} className="shrink-0" />
                {type}
              </span>
            ) : null}
            {role.location ? (
              <span className="inline-flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
                <MapPin size={14} className="shrink-0" />
                {role.location}
              </span>
            ) : null}
            {applyBy ? <span data-testid="job-apply-by">{applyBy}</span> : null}
          </p>
        ) : null}
        <Link
          href={`/jobs/${role.id}`}
          aria-label={`View position: ${role.title}`}
          className="inline-flex min-h-11 items-center border-b-2 border-[#BF6F42] px-4 text-sm font-extrabold uppercase text-[#E4BF8B] no-underline after:absolute after:inset-0 hover:no-underline focus-visible:outline-none"
        >
          View position
        </Link>
      </div>
    </li>
  );
}

/**
 * E11-REQ-06..08: the open positions as photo cards, under the church's heading. Filters run in the browser, in
 * place (no navigation); the URL keeps the choice with `history.replaceState`
 * so a filtered link can be shared. With JavaScript off every role shows.
 */
export function JobBoard({ jobs }: { jobs: ListedRole[] }) {
  const search = useSyncExternalStore(subscribeUrl, urlSearch, noSearch);
  const wide = useSyncExternalStore(subscribeWide, isWide, notWide);
  // D6: the filter form is a disclosure on phones (closed until opened) and always open from 760px.
  const [phoneOpen, setPhoneOpen] = useState(false);
  const statusLine = useRef<HTMLParagraphElement>(null);

  const departments = useMemo(() => distinct(jobs.map((j) => j.department)), [jobs]);
  const locations = useMemo(() => distinct(jobs.map((j) => j.location)), [jobs]);
  const types = useMemo(
    () => EMPLOYMENT_TYPES.filter((t) => new Set(jobs.map((j) => j.employmentType).filter(Boolean)).has(t.value)),
    [jobs],
  );
  // D4: a filter shows only when it has at least two values to choose between.
  const showDepartment = departments.length >= 2;
  const showLocation = locations.length >= 2;
  const showType = types.length >= 2;
  const hasFilters = showDepartment || showLocation || showType;

  // The choice lives in the URL (a shared link); values that no longer exist are ignored.
  const filters = useMemo<Filters>(() => {
    const params = new URLSearchParams(search);
    const pick = (key: string, allowed: string[]) => {
      const value = params.get(key) ?? "";
      return allowed.includes(value) ? value : "";
    };
    return {
      department: showDepartment ? pick("department", departments) : "",
      location: showLocation ? pick("location", locations) : "",
      type: showType ? pick("type", types.map((t) => t.value)) : "",
    };
  }, [search, departments, locations, types, showDepartment, showLocation, showType]);

  function change(next: Filters) {
    const url = new URL(window.location.href);
    for (const [key, value] of [
      ["department", next.department],
      ["location", next.location],
      ["type", next.type],
    ] as const) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url);
    window.dispatchEvent(new Event(URL_EVENT));
  }

  const shown = jobs.filter(
    (j) =>
      (!filters.department || j.department === filters.department) &&
      (!filters.location || j.location === filters.location) &&
      (!filters.type || j.employmentType === filters.type),
  );
  const active = [filters.department, filters.location, filters.type].filter(Boolean).length;

  const status = active === 0 ? `Showing all ${plural(jobs.length)}` : `Showing ${shown.length} of ${plural(jobs.length)}`;
  /** The Clear buttons unmount when the filters clear, so focus moves to the status line (WCAG 2.4.3). */
  function clearAll() {
    change(NO_FILTERS);
    statusLine.current?.focus();
  }
  const clear = (
    <button type="button" onClick={clearAll} className={button({ variant: "ghost" })}>
      Clear filters
    </button>
  );

  return (
    <section aria-labelledby="open-positions-title" className="flex flex-col items-center gap-4 pt-2 text-center" data-testid="job-board">
      <h2 id="open-positions-title" className="church-title">
        Job Opportunities
      </h2>
      <p className="max-w-[760px] text-base min-[760px]:text-lg">
        Looking to be part of what God is doing here on an employment level? We may have an opportunity for you!
      </p>

      {jobs.length === 0 ? (
        <div className="w-full max-w-[640px] rounded-[18px] bg-[#EFE9DA] px-5 py-10" data-testid="no-jobs">
          <p className="church-serif text-[1.75rem] leading-tight">No open positions right now.</p>
          <p className="mt-2 text-base">Please check back soon. New roles are posted here first.</p>
        </div>
      ) : (
        <>
          {hasFilters ? (
            <details
              open={wide || phoneOpen}
              onToggle={(e) => {
                if (!wide) setPhoneOpen(e.currentTarget.open);
              }}
              className="w-full text-left"
              data-testid="filters"
            >
              <summary className="flex min-h-11 cursor-pointer items-center justify-center gap-2 text-sm font-semibold min-[760px]:hidden">
                Filter positions
                {active > 0 ? (
                  <span className="rounded-(--radius-full) bg-[#EFE9DA] px-2 py-0.5 text-[13px] tabular-nums text-accent-soft-text">{active} active</span>
                ) : null}
              </summary>
              <form role="search" aria-label="Filter positions" onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-3 pb-2 pt-1 min-[760px]:flex-row min-[760px]:flex-wrap min-[760px]:items-end min-[760px]:justify-center min-[760px]:pb-0 min-[760px]:pt-0">
                {showDepartment ? (
                  <div className="min-[760px]:w-56">
                    <label htmlFor="filter-department" className="mb-1 block text-sm font-semibold">
                      Department
                    </label>
                    <select id="filter-department" className={input} value={filters.department} onChange={(e) => change({ ...filters, department: e.target.value })}>
                      <option value="">All departments</option>
                      {departments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {showLocation ? (
                  <div className="min-[760px]:w-56">
                    <label htmlFor="filter-location" className="mb-1 block text-sm font-semibold">
                      Location
                    </label>
                    <select id="filter-location" className={input} value={filters.location} onChange={(e) => change({ ...filters, location: e.target.value })}>
                      <option value="">All locations</option>
                      {locations.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {showType ? (
                  <div className="min-[760px]:w-56">
                    <label htmlFor="filter-type" className="mb-1 block text-sm font-semibold">
                      Employment type
                    </label>
                    <select id="filter-type" className={input} value={filters.type} onChange={(e) => change({ ...filters, type: e.target.value })}>
                      <option value="">All types</option>
                      {types.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                {active > 0 ? clear : null}
              </form>
            </details>
          ) : null}

          {hasFilters ? (
            <p ref={statusLine} tabIndex={-1} role="status" className="text-sm text-text-muted outline-none" data-testid="job-status">
              {status}
            </p>
          ) : null}

          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-5 py-10" data-testid="no-matches">
              <p className="text-base font-semibold">No positions match these filters.</p>
              <div className="mt-3">
                <button type="button" onClick={clearAll} className={button({ variant: "secondary" })}>
                  Clear filters
                </button>
              </div>
            </div>
          ) : (
            <ul className="m-0 flex w-full list-none flex-wrap justify-center gap-4 p-0" data-testid="job-list">
              {shown.map((role, index) => (
                <Card key={role.id} role={role} eager={index < 2} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
