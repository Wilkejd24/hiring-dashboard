"use client";

import Link from "@/app/ui/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { employmentTypeLabel, EMPLOYMENT_TYPES, formatApplyBy } from "@/src/hiring/model";
import { BriefcaseBusiness, ChevronRight, Clock, MapPin } from "@/app/ui/icons";
import { button, input } from "@/app/ui/styles";

/** What the list needs of a role: no description, so the page ships none of it. */
export type ListedRole = {
  id: string;
  title: string;
  department: string | null;
  location: string | null;
  employmentType: string | null;
  /** E13-REQ-21: last day to apply (`YYYY-MM-DD`), or null. */
  applyBy: string | null;
};

type Filters = { department: string; location: string; type: string };
const NO_FILTERS: Filters = { department: "", location: "", type: "" };
const OTHER_POSITIONS = "Other positions";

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


/** The whole row is the link (D7): title, then location and type, then a chevron. */
function Row({ role }: { role: ListedRole }) {
  return (
    <li>
      <Link
        href={`/jobs/${role.id}`}
        data-testid="job"
        className="grid min-h-11 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline min-[760px]:px-5 min-[760px]:grid-cols-[minmax(0,1fr)_minmax(0,200px)_150px_16px] min-[760px]:py-3.5"
      >
        <span className="min-w-0 break-words text-[15px] font-semibold text-accent">{role.title}</span>
        <ChevronRight size={16} className="text-text-faint min-[760px]:order-last min-[760px]:col-start-4 min-[760px]:row-start-1" />
        {/* Phone: one wrapping line under the title. Laptop: two columns. */}
        <span className={`col-span-2 flex-wrap gap-x-4 gap-y-1 text-sm text-text-muted min-[760px]:contents ${role.location || role.employmentType || role.applyBy ? "flex" : "hidden"}`}>
          <MetaColumns role={role} />
        </span>
      </Link>
    </li>
  );
}

/** Laptop keeps location and type in their own columns even when one is missing; phones leave a missing one out. */
function MetaColumns({ role }: { role: ListedRole }) {
  const type = employmentTypeLabel(role.employmentType);
  const applyBy = formatApplyBy(role.applyBy);
  return (
    <>
      <span className={`min-w-0 items-center gap-1.5 break-words min-[760px]:flex ${role.location ? "inline-flex" : "hidden"}`}>
        {role.location ? (
          <>
            <MapPin size={14} className="shrink-0 text-text-faint" />
            {role.location}
          </>
        ) : null}
      </span>
      <span className={`items-center gap-1.5 min-[760px]:flex ${type ? "inline-flex" : "hidden"}`}>
        {type ? (
          <>
            <Clock size={14} className="shrink-0 text-text-faint" />
            {type}
          </>
        ) : null}
      </span>
      {applyBy ? (
        <span className="min-w-0 max-[759px]:inline-flex min-[760px]:col-start-1 min-[760px]:col-end-4" data-testid="job-apply-by">
          {applyBy}
        </span>
      ) : null}
    </>
  );
}

/**
 * E11-REQ-06..08: the "Open positions" card. Filters run in the browser, in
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

  // D4: department groups only when some listed role has a department; those without one go last.
  const grouped = jobs.some((j) => j.department);
  const groups = grouped
    ? [
        ...distinct(shown.map((j) => j.department)).map((name) => ({ name, roles: shown.filter((j) => j.department === name) })),
        ...(shown.some((j) => !j.department) ? [{ name: OTHER_POSITIONS, roles: shown.filter((j) => !j.department) }] : []),
      ]
    : [{ name: "", roles: shown }];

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
    <section aria-labelledby="open-positions-title" className="rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="job-board">
      <div className="flex items-center gap-3 border-b border-divider px-4 py-4 min-[760px]:px-5">
        <h2 id="open-positions-title" className="text-xl">
          Open positions
        </h2>
        <span className="rounded-(--radius-full) bg-accent-soft px-2.5 py-0.5 text-[13px] font-semibold tabular-nums text-accent-soft-text" data-testid="job-count">
          {jobs.length}
        </span>
      </div>

      {jobs.length === 0 ? (
        <div className="flex flex-col items-center gap-1 px-5 py-10 text-center" data-testid="no-jobs">
          <BriefcaseBusiness size={24} className="mb-1 text-text-muted" />
          <p className="text-base font-semibold">No positions are open right now.</p>
          <p className="text-sm text-text-muted">New roles are posted here first. Please check back soon.</p>
        </div>
      ) : (
        <>
          {hasFilters ? (
            <details
              open={wide || phoneOpen}
              onToggle={(e) => {
                if (!wide) setPhoneOpen(e.currentTarget.open);
              }}
              className="border-b border-divider px-4 py-2 min-[760px]:px-5 min-[760px]:py-4"
              data-testid="filters"
            >
              <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold min-[760px]:hidden">
                Filter positions
                {active > 0 ? (
                  <span className="rounded-(--radius-full) bg-accent-soft px-2 py-0.5 text-[13px] tabular-nums text-accent-soft-text">{active} active</span>
                ) : null}
              </summary>
              <form role="search" aria-label="Filter positions" onSubmit={(e) => e.preventDefault()} className="flex flex-col gap-3 pb-2 pt-1 min-[760px]:flex-row min-[760px]:flex-wrap min-[760px]:items-end min-[760px]:pb-0 min-[760px]:pt-0">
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

          <p ref={statusLine} tabIndex={-1} role="status" className="px-4 pt-3 text-sm text-text-muted outline-none min-[760px]:px-5" data-testid="job-status">
            {status}
          </p>

          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-1 px-5 py-10 text-center" data-testid="no-matches">
              <p className="text-base font-semibold">No positions match these filters.</p>
              <div className="mt-3">
                <button type="button" onClick={clearAll} className={button({ variant: "secondary" })}>
                  Clear filters
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col pb-2 pt-2" data-testid="job-list">
              {groups.map((group, index) => (
                <section key={index} aria-labelledby={group.name ? `job-group-${index}` : "open-positions-title"} data-testid="job-group">
                  {group.name ? (
                    <h3 id={`job-group-${index}`} className="bg-surface-subtle px-4 py-2 text-sm min-[760px]:px-5">
                      {group.name} ({group.roles.length})
                    </h3>
                  ) : null}
                  <ul className="m-0 list-none divide-y divide-divider p-0">
                    {group.roles.map((role) => (
                      <Row key={role.id} role={role} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
